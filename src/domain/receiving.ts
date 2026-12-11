/**
 * Receiving: goods arrive at the dock against a purchase order (or unplanned, with a reason).
 *
 * One transaction does all of this, or none of it:
 *  - one internal AT batch (lot) per receipt line, linked to the supplier batch, PO and COA;
 *  - one LPN per pallet / drum / IBC / bag, on the receiving dock;
 *  - QC status QUARANTINE for every item that needs QC (all raw materials);
 *  - an incoming inspection (the digital QC-INC form) with the approved spec;
 *  - received quantities and status on the PO;
 *  - RECEIVE rows in the inventory ledger;
 *  - putaway tasks with a suggested location for each LPN.
 */
import { ObjectId, type ClientSession } from "mongodb";
import { withTransaction } from "@/db/client";
import { col } from "@/db/collections";
import type {
  InspectionDoc,
  ItemDoc,
  LotDoc,
  LpnDoc,
  ReceiptDoc,
  ReceiptLine,
  SettingsDoc,
  TaskDoc,
} from "@/db/types";
import { codes } from "./codes";
import { audit, DomainError, ledger, notFound, requirePerm, round3, siteSettings, stamp, type Ctx } from "./context";
import { lineStatus, statusAfterReceipt } from "./purchase-orders";
import { suggestLocations } from "./putaway";
import { evaluateInspection, resultsFromSpec } from "./qc-rules";

export interface ReceivePallet {
  count: number; // number of LPNs like this
  qtyEach: number; // base UOM per LPN
  containerTypeId?: string | null;
  unitsEach?: number | null; // e.g. 40 bags on the pallet
}

export interface ReceiveLineInput {
  poLineNo?: number | null;
  itemId?: string | null;
  supplierBatch: string;
  mfgDate?: string | null;
  expiryDate?: string | null;
  coaReceived: boolean;
  pallets: ReceivePallet[];
}

export interface ReceiveInput {
  poId?: string | null;
  supplierId?: string | null;
  deliveryNote: string;
  vehicleRef?: string | null;
  containerNo?: string | null;
  checks: { deliveryNoteMatch: boolean; productMatch: boolean; supplierMatch: boolean };
  unplannedReason?: string | null;
  dockLocationId?: string | null;
  notes?: string | null;
  lines: ReceiveLineInput[];
}

export interface ReceiveResult {
  receipt: ReceiptDoc;
  lpnCodes: string[];
  lotCodes: string[];
  warnings: string[];
}

const oid = (id: string | null | undefined, what: string) => {
  if (!id || !ObjectId.isValid(id)) throw notFound(what);
  return new ObjectId(id);
};
const addDays = (d: Date, days: number) => new Date(d.getTime() + days * 86400000);

export async function createInspectionForLot(
  ctx: Ctx,
  lot: LotDoc,
  item: ItemDoc,
  extra: Partial<InspectionDoc>,
  session: ClientSession,
): Promise<InspectionDoc> {
  const spec = await col(ctx.db).qcSpecs.findOne({ itemId: item._id, status: "APPROVED" }, { sort: { version: -1 }, session });
  const now = new Date();
  const base: InspectionDoc = {
    _id: new ObjectId(),
    siteId: ctx.site._id,
    code: await codes.inspection(ctx, session),
    type: "INCOMING",
    status: "PENDING",
    lotId: lot._id,
    lotCode: lot.code,
    itemId: item._id,
    itemCode: item.code,
    itemName: item.name,
    supplierName: lot.supplierName ?? null,
    supplierBatch: lot.supplierBatch ?? null,
    poNumber: lot.poNumber ?? null,
    receiptCode: null,
    productionOrderId: null,
    qty: lot.qtyReceived,
    uom: lot.uom,
    specId: spec?._id ?? null,
    specVersion: spec?.version ?? null,
    delivery: { deliveryNoteMatch: null, productMatch: null, supplierMatch: null },
    packaging: { tearsHolesLeaks: null, moistureDamage: null, contamination: null, photoTaken: null },
    results: spec ? resultsFromSpec(spec.parameters, spec.defaultTolerancePct) : [],
    sampleId: null,
    sampleCode: null,
    comments: null,
    outcome: "INCOMPLETE",
    failures: [],
    decision: null,
    concessionReason: null,
    inspectedBy: null,
    decidedBy: null,
    attachmentIds: [],
    createdAt: now,
    updatedAt: now,
    version: 0,
    ...extra,
  };
  const ev = evaluateInspection(base);
  base.outcome = ev.outcome;
  base.failures = ev.failures;
  await col(ctx.db).inspections.insertOne(base, { session });
  return base;
}

/** Creates one putaway task per LPN, each with a suggested location. */
export async function createPutawayTasks(
  ctx: Ctx,
  lpns: LpnDoc[],
  item: ItemDoc,
  lot: LotDoc,
  settings: SettingsDoc,
  ref: { refType: TaskDoc["refType"]; refId: ObjectId; refCode: string },
  session: ClientSession,
): Promise<void> {
  if (!lpns.length) return;
  const suggestions = await suggestLocations(ctx, item, lot, settings, { session, limit: lpns.length });
  const taskCodes = await codes.tasks(ctx, lpns.length, session);
  const now = new Date();
  await col(ctx.db).tasks.insertMany(
    lpns.map((lpn, i) => {
      const to = suggestions.length ? suggestions[Math.min(i, suggestions.length - 1)] : null;
      return {
        _id: new ObjectId(),
        siteId: ctx.site._id,
        code: taskCodes[i],
        type: "PUTAWAY",
        status: "OPEN",
        priority: lot.qcStatus === "RELEASED" ? 3 : 2,
        ...ref,
        refLineNo: null,
        itemId: item._id,
        itemCode: item.code,
        itemName: item.name,
        lotId: lot._id,
        lotCode: lot.code,
        lpnId: lpn._id,
        lpnCode: lpn.code,
        qty: lpn.qty,
        qtyDone: 0,
        uom: lpn.uom,
        fromLocationId: lpn.locationId,
        fromLocationCode: lpn.locationCode,
        toLocationId: to?._id ?? null,
        toLocationCode: to?.code ?? null,
        assignedTo: null,
        completedBy: null,
        createdAt: now,
        updatedAt: now,
      } satisfies TaskDoc;
    }),
    { session },
  );
}

export async function receive(ctx: Ctx, input: ReceiveInput): Promise<ReceiveResult> {
  requirePerm(ctx, "receive");
  if (!input.deliveryNote?.trim()) throw new DomainError("DELIVERY_NOTE", "Enter the delivery note number");
  if (!input.lines.length) throw new DomainError("NO_LINES", "Add at least one line");

  return withTransaction(ctx.db, async (session) => {
    const c = col(ctx.db);
    const settings = await siteSettings(ctx, session);
    const warnings: string[] = [];
    const now = new Date();

    // ---- order and supplier
    const po = input.poId ? await c.purchaseOrders.findOne({ _id: oid(input.poId, "Purchase order"), siteId: ctx.site._id }, { session }) : null;
    if (input.poId && !po) throw notFound("Purchase order");
    if (po && ["RECEIVED", "CLOSED", "CANCELLED"].includes(po.status)) {
      throw new DomainError("PO_CLOSED", `PO ${po.poNumber} is ${po.status.toLowerCase()} and cannot be received against`);
    }
    if (!po && !input.unplannedReason) throw new DomainError("UNPLANNED_REASON", "Give a reason for receiving without a purchase order");
    const supplier = await c.suppliers.findOne({ _id: po ? po.supplierId : oid(input.supplierId, "Supplier") }, { session });
    if (!supplier) throw notFound("Supplier");
    if (supplier.status === "BLOCKED") throw new DomainError("SUPPLIER_BLOCKED", `${supplier.name} is blocked. Do not accept this delivery.`);
    if (supplier.status === "PENDING") throw new DomainError("SUPPLIER_NOT_APPROVED", `${supplier.name} is not yet an approved supplier`);
    if (supplier.status === "CONDITIONAL") warnings.push(`${supplier.name} is conditionally approved.`);

    const dock = input.dockLocationId
      ? await c.locations.findOne({ _id: oid(input.dockLocationId, "Dock"), siteId: ctx.site._id }, { session })
      : await c.locations.findOne({ siteId: ctx.site._id, type: "RECEIVING", active: true, blocked: false }, { sort: { sequence: 1 }, session });
    if (!dock) throw new DomainError("NO_DOCK", "Set up a receiving location for this site first");

    const poLines = po ? po.lines.map((l) => ({ ...l })) : [];
    const receiptId = new ObjectId();
    const receiptCode = await codes.grn(ctx, session);
    const receiptLines: ReceiptLine[] = [];
    const lpnCodes: string[] = [];
    const lotCodes: string[] = [];

    for (const [index, line] of input.lines.entries()) {
      const label = `Line ${index + 1}`;
      const poLine = po && line.poLineNo ? poLines.find((l) => l.lineNo === line.poLineNo) : null;
      if (po && !poLine) throw new DomainError("PO_LINE", `${label}: choose a line of PO ${po.poNumber}`);
      if (poLine && ["CLOSED", "CANCELLED"].includes(poLine.status)) throw new DomainError("PO_LINE_CLOSED", `${label}: that PO line is closed`);
      const item = await c.items.findOne({ _id: poLine ? poLine.itemId : oid(line.itemId, "Item") }, { session });
      if (!item || !item.active) throw notFound(`${label}: item`);
      if (supplier.approvedItemIds.length && !supplier.approvedItemIds.some((id) => id.equals(item._id))) {
        warnings.push(`${item.name} is not on ${supplier.name}'s approved item list.`);
      }
      if (!line.supplierBatch?.trim()) throw new DomainError("SUPPLIER_BATCH", `${label}: enter the supplier's batch number`);
      if (supplier.coaRequired && !line.coaReceived) warnings.push(`${item.name}: no COA received. QC will need it before release.`);
      if (!line.pallets.length) throw new DomainError("NO_PALLETS", `${label}: add the pallets or containers received`);

      let lpnCount = 0;
      let qty = 0;
      for (const p of line.pallets) {
        if (!Number.isInteger(p.count) || p.count < 1 || p.count > 500) throw new DomainError("BAD_COUNT", `${label}: number of LPNs must be 1 to 500`);
        if (!(p.qtyEach > 0)) throw new DomainError("BAD_QTY", `${label}: quantity per LPN must be above zero`);
        lpnCount += p.count;
        qty += p.count * p.qtyEach;
      }
      qty = round3(qty);

      if (poLine) {
        const max = poLine.qtyOrdered * (1 + settings.overReceiptTolerancePct / 100);
        if (poLine.qtyReceived + qty > max + 1e-9) {
          throw new DomainError(
            "OVER_RECEIPT",
            `${label}: ${qty} ${item.baseUom} would take ${item.name} over the ordered ${poLine.qtyOrdered} ${poLine.uom} by more than ${settings.overReceiptTolerancePct}%`,
          );
        }
        poLine.qtyReceived = round3(poLine.qtyReceived + qty);
        poLine.status = lineStatus(poLine);
      }

      // ---- lot (internal AT batch)
      const mfgDate = line.mfgDate ? new Date(line.mfgDate) : null;
      const expiryDate = line.expiryDate ? new Date(line.expiryDate) : item.shelfLifeDays ? addDays(mfgDate ?? now, item.shelfLifeDays) : null;
      if (expiryDate && expiryDate < now) throw new DomainError("EXPIRED_ON_ARRIVAL", `${label}: this batch is already past its expiry date`);
      const qcStatus = item.qcRequired ? "QUARANTINE" : "RELEASED";
      const lot: LotDoc = {
        _id: new ObjectId(),
        siteId: ctx.site._id,
        code: await codes.lot(ctx, "R", session, now),
        itemId: item._id,
        itemCode: item.code,
        itemName: item.name,
        itemType: item.type,
        origin: "RECEIPT",
        supplierId: supplier._id,
        supplierName: supplier.name,
        supplierBatch: line.supplierBatch.trim(),
        poId: po?._id ?? null,
        poNumber: po?.poNumber ?? null,
        receiptId,
        productionOrderId: null,
        mfgDate,
        expiryDate,
        retestDate: item.retestDays ? addDays(now, item.retestDays) : null,
        receivedAt: now,
        qcStatus,
        qcInspectionId: null,
        coaReceived: !!line.coaReceived,
        holdCount: 0,
        qtyReceived: qty,
        uom: item.baseUom,
        statusHistory: [{ status: qcStatus, at: now, by: ctx.user.name, note: `Received on ${receiptCode}` }],
        createdAt: now,
        updatedAt: now,
        version: 0,
      };

      // ---- LPNs
      const newCodes = await codes.lpns(ctx, lpnCount, session);
      const containerIds = [...new Set(line.pallets.map((p) => p.containerTypeId).filter(Boolean))] as string[];
      const containers = containerIds.length
        ? await c.containerTypes.find({ _id: { $in: containerIds.map((id) => oid(id, "Container type")) } }, { session }).toArray()
        : [];
      const lpns: LpnDoc[] = [];
      let k = 0;
      for (const p of line.pallets) {
        const ct = p.containerTypeId ? containers.find((x) => x._id.equals(oid(p.containerTypeId, "Container type"))) : null;
        for (let n = 0; n < p.count; n++) {
          lpns.push({
            _id: new ObjectId(),
            siteId: ctx.site._id,
            code: newCodes[k++],
            itemId: item._id,
            itemCode: item.code,
            itemName: item.name,
            itemType: item.type,
            lotId: lot._id,
            lotCode: lot.code,
            qty: round3(p.qtyEach),
            uom: item.baseUom,
            allocatedQty: 0,
            containerTypeId: ct?._id ?? null,
            containerCode: ct?.code ?? null,
            units: p.unitsEach ?? null,
            locationId: dock._id,
            locationCode: dock.code,
            status: "RECEIVED",
            qcStatus,
            holdCount: 0,
            parentLpnId: null,
            source: "RECEIPT",
            sourceRefId: receiptId,
            createdAt: now,
            updatedAt: now,
            version: 0,
          });
        }
      }

      // ---- inspection
      if (item.qcRequired) {
        const insp = await createInspectionForLot(
          ctx,
          lot,
          item,
          {
            receiptCode,
            delivery: {
              deliveryNoteMatch: input.checks.deliveryNoteMatch,
              productMatch: input.checks.productMatch,
              supplierMatch: input.checks.supplierMatch,
            },
          },
          session,
        );
        lot.qcInspectionId = insp._id;
      }

      await c.lots.insertOne(lot, { session });
      await c.lpns.insertMany(lpns, { session });
      await ledger(
        ctx,
        lpns.map((l) => ({
          type: "RECEIVE",
          lpnId: l._id,
          lpnCode: l.code,
          lotId: lot._id,
          lotCode: lot.code,
          itemId: item._id,
          itemCode: item.code,
          qtyDelta: l.qty,
          qtyAfter: l.qty,
          uom: l.uom,
          toLocationId: dock._id,
          toLocationCode: dock.code,
          statusTo: qcStatus,
          refType: "RECEIPT",
          refId: receiptId,
          refCode: receiptCode,
        })),
        session,
      );
      await createPutawayTasks(ctx, lpns, item, lot, settings, { refType: "RECEIPT", refId: receiptId, refCode: receiptCode }, session);

      receiptLines.push({
        lineNo: index + 1,
        poLineNo: poLine?.lineNo ?? null,
        itemId: item._id,
        itemCode: item.code,
        itemName: item.name,
        lotId: lot._id,
        lotCode: lot.code,
        supplierBatch: lot.supplierBatch!,
        qty,
        uom: item.baseUom,
        lpnIds: lpns.map((l) => l._id),
        coaReceived: !!line.coaReceived,
      });
      lpnCodes.push(...lpns.map((l) => l.code));
      lotCodes.push(lot.code);
    }

    const receipt: ReceiptDoc = {
      _id: receiptId,
      siteId: ctx.site._id,
      code: receiptCode,
      poId: po?._id ?? null,
      poNumber: po?.poNumber ?? null,
      supplierId: supplier._id,
      supplierName: supplier.name,
      deliveryNote: input.deliveryNote.trim(),
      vehicleRef: input.vehicleRef ?? null,
      containerNo: input.containerNo ?? null,
      checks: input.checks,
      unplannedReason: po ? null : input.unplannedReason ?? null,
      lines: receiptLines,
      notes: input.notes ?? null,
      receivedBy: stamp(ctx, now),
      createdAt: now,
    };
    await c.receipts.insertOne(receipt, { session });

    if (po) {
      const status = statusAfterReceipt({ status: po.status, lines: poLines });
      const res = await c.purchaseOrders.updateOne(
        { _id: po._id, version: po.version },
        {
          $set: { lines: poLines, status, updatedAt: now },
          $push: { milestones: { type: "RECEIVED", at: now, by: ctx.user.name, note: `${receiptCode}, delivery note ${receipt.deliveryNote}` } },
          $inc: { version: 1 },
        },
        { session },
      );
      if (!res.modifiedCount) throw new DomainError("CONFLICT", "The order changed while you were receiving. Please try again.", 409);
    }
    if (!input.checks.deliveryNoteMatch || !input.checks.productMatch || !input.checks.supplierMatch) {
      warnings.push("Delivery checks did not all match. QC will see this on the inspection.");
    }

    await audit(
      ctx,
      {
        action: "RECEIPT_CREATED",
        entityType: "RECEIPT",
        entityId: receiptId,
        entityCode: receiptCode,
        details: { po: po?.poNumber ?? null, lots: lotCodes, lpns: lpnCodes.length, warnings },
      },
      session,
    );
    return { receipt, lpnCodes, lotCodes, warnings };
  });
}
