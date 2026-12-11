/**
 * Open orders: purchase orders for raw materials and packaging, and the inbound shipments
 * (a container or a flight) that carry them from suppliers around the world.
 */
import { ObjectId } from "mongodb";
import { col } from "@/db/collections";
import { withTransaction } from "@/db/client";
import type { InboundShipmentDoc, PoLine, PoStatus, PurchaseOrderDoc } from "@/db/types";
import { audit, DomainError, notFound, requirePerm, round3, stamp, type Ctx } from "./context";
import { codes } from "./codes";

const ORDER: PoStatus[] = [
  "OPEN",
  "CONFIRMED",
  "IN_TRANSIT",
  "AT_PORT",
  "CUSTOMS",
  "ARRIVED",
  "PARTIALLY_RECEIVED",
  "RECEIVED",
  "CLOSED",
  "CANCELLED",
];
export const OPEN_PO_STATUSES: PoStatus[] = ["OPEN", "CONFIRMED", "IN_TRANSIT", "AT_PORT", "CUSTOMS", "ARRIVED", "PARTIALLY_RECEIVED"];

/** Milestones people record, and the status each moves the order to. */
export const MILESTONES: Record<string, PoStatus | null> = {
  CONFIRMED: "CONFIRMED",
  SHIPPED: "IN_TRANSIT",
  AT_PORT: "AT_PORT",
  CUSTOMS: "CUSTOMS",
  CUSTOMS_CLEARED: "CUSTOMS",
  ARRIVED: "ARRIVED",
  NOTE: null,
};

/** Statuses only move forward until receiving starts. */
export function advance(current: PoStatus, to: PoStatus | null): PoStatus {
  if (!to) return current;
  const rank = (s: PoStatus) => ORDER.indexOf(s);
  if (rank(current) >= rank("PARTIALLY_RECEIVED")) return current;
  return rank(to) > rank(current) ? to : current;
}

/** Status after receipts: all lines in, some in, or unchanged. */
export function statusAfterReceipt(po: Pick<PurchaseOrderDoc, "status" | "lines">): PoStatus {
  const live = po.lines.filter((l) => l.status !== "CANCELLED");
  if (live.length && live.every((l) => l.qtyReceived + 1e-9 >= l.qtyOrdered || l.status === "CLOSED")) return "RECEIVED";
  if (live.some((l) => l.qtyReceived > 0)) return "PARTIALLY_RECEIVED";
  return po.status;
}

export function lineStatus(l: Pick<PoLine, "qtyReceived" | "qtyOrdered" | "status">): PoLine["status"] {
  if (l.status === "CANCELLED" || l.status === "CLOSED") return l.status;
  if (l.qtyReceived + 1e-9 >= l.qtyOrdered) return "RECEIVED";
  return l.qtyReceived > 0 ? "PARTIAL" : "OPEN";
}

const toId = (id: string, what: string) => {
  if (!ObjectId.isValid(id)) throw notFound(what);
  return new ObjectId(id);
};

export interface PoInput {
  poNumber: string;
  supplierId: string;
  orderDate?: string | null;
  eta?: string | null;
  etd?: string | null;
  incoterms?: string | null;
  originCountry?: string | null;
  shippingMode?: "SEA" | "AIR" | "ROAD" | "RAIL" | null;
  reference?: string | null;
  notes?: string | null;
  lines: { itemId: string; qty: number }[];
}

const asDate = (s?: string | null) => (s ? new Date(s) : null);

export async function createPo(ctx: Ctx, input: PoInput, source: "MANUAL" | "IMPORT" = "MANUAL"): Promise<PurchaseOrderDoc> {
  requirePerm(ctx, "po.manage");
  const c = col(ctx.db);
  const supplier = await c.suppliers.findOne({ _id: toId(input.supplierId, "Supplier") });
  if (!supplier) throw notFound("Supplier");
  if (supplier.status === "BLOCKED") throw new DomainError("SUPPLIER_BLOCKED", `${supplier.name} is blocked. Orders cannot be placed.`);
  if (!input.lines.length) throw new DomainError("NO_LINES", "Add at least one line");
  const items = await c.items.find({ _id: { $in: input.lines.map((l) => toId(l.itemId, "Item")) } }).toArray();
  const now = new Date();
  const lines: PoLine[] = input.lines.map((l, i) => {
    const item = items.find((it) => it._id.equals(toId(l.itemId, "Item")));
    if (!item) throw notFound(`Item on line ${i + 1}`);
    if (!(l.qty > 0)) throw new DomainError("BAD_QTY", `Line ${i + 1}: quantity must be more than zero`);
    return {
      lineNo: i + 1,
      itemId: item._id,
      itemCode: item.code,
      itemName: item.name,
      qtyOrdered: round3(l.qty),
      uom: item.baseUom,
      qtyReceived: 0,
      qtyRejected: 0,
      status: "OPEN",
    };
  });
  const doc: PurchaseOrderDoc = {
    _id: new ObjectId(),
    siteId: ctx.site._id,
    poNumber: input.poNumber.trim().toUpperCase(),
    supplierId: supplier._id,
    supplierCode: supplier.code,
    supplierName: supplier.name,
    status: "OPEN",
    orderDate: asDate(input.orderDate) ?? now,
    eta: asDate(input.eta),
    etd: asDate(input.etd),
    incoterms: input.incoterms ?? null,
    originCountry: input.originCountry ?? supplier.country ?? null,
    shippingMode: input.shippingMode ?? null,
    shipmentId: null,
    reference: input.reference ?? null,
    notes: input.notes ?? null,
    lines,
    milestones: [{ type: "ORDERED", at: asDate(input.orderDate) ?? now, by: ctx.user.name }],
    source,
    createdBy: stamp(ctx, now),
    createdAt: now,
    updatedAt: now,
    version: 0,
  };
  try {
    await c.purchaseOrders.insertOne(doc);
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new DomainError("DUPLICATE", `PO ${doc.poNumber} already exists at this site`, 409);
    throw err;
  }
  await audit(ctx, { action: "PO_CREATED", entityType: "PURCHASE_ORDER", entityId: doc._id, entityCode: doc.poNumber, after: { lines: lines.length, source } });
  return doc;
}

export interface PoPatch {
  eta?: string | null;
  etd?: string | null;
  incoterms?: string | null;
  originCountry?: string | null;
  shippingMode?: PurchaseOrderDoc["shippingMode"];
  reference?: string | null;
  notes?: string | null;
}

export async function updatePo(ctx: Ctx, id: string, patch: PoPatch): Promise<void> {
  requirePerm(ctx, "po.manage");
  const c = col(ctx.db);
  const po = await c.purchaseOrders.findOne({ _id: toId(id, "Purchase order"), siteId: ctx.site._id });
  if (!po) throw notFound("Purchase order");
  const set: Partial<PurchaseOrderDoc> = { updatedAt: new Date() };
  if (patch.eta !== undefined) set.eta = asDate(patch.eta);
  if (patch.etd !== undefined) set.etd = asDate(patch.etd);
  for (const k of ["incoterms", "originCountry", "shippingMode", "reference", "notes"] as const) {
    if (patch[k] !== undefined) (set as Record<string, unknown>)[k] = patch[k];
  }
  await c.purchaseOrders.updateOne({ _id: po._id }, { $set: set, $inc: { version: 1 } });
  await audit(ctx, {
    action: "PO_UPDATED",
    entityType: "PURCHASE_ORDER",
    entityId: po._id,
    entityCode: po.poNumber,
    before: Object.fromEntries(Object.keys(set).filter((k) => k !== "updatedAt").map((k) => [k, (po as unknown as Record<string, unknown>)[k]])),
    after: set,
  });
}

export async function addMilestone(ctx: Ctx, id: string, input: { type: string; at?: string | null; note?: string | null; eta?: string | null }) {
  requirePerm(ctx, "po.manage");
  if (!(input.type in MILESTONES)) throw new DomainError("BAD_MILESTONE", "Unknown milestone");
  const c = col(ctx.db);
  const po = await c.purchaseOrders.findOne({ _id: toId(id, "Purchase order"), siteId: ctx.site._id });
  if (!po) throw notFound("Purchase order");
  if (po.status === "CANCELLED" || po.status === "CLOSED") throw new DomainError("PO_CLOSED", "This order is closed");
  const status = advance(po.status, MILESTONES[input.type]);
  const set: Partial<PurchaseOrderDoc> = { status, updatedAt: new Date() };
  if (input.eta) set.eta = new Date(input.eta);
  await c.purchaseOrders.updateOne(
    { _id: po._id },
    {
      $set: set,
      $push: { milestones: { type: input.type, at: input.at ? new Date(input.at) : new Date(), by: ctx.user.name, note: input.note ?? undefined } },
      $inc: { version: 1 },
    },
  );
  await audit(ctx, { action: "PO_MILESTONE", entityType: "PURCHASE_ORDER", entityId: po._id, entityCode: po.poNumber, details: { type: input.type, from: po.status, to: status } });
}

export async function closePo(ctx: Ctx, id: string, mode: "CLOSE" | "CANCEL", note: string) {
  requirePerm(ctx, "po.manage");
  const c = col(ctx.db);
  const po = await c.purchaseOrders.findOne({ _id: toId(id, "Purchase order"), siteId: ctx.site._id });
  if (!po) throw notFound("Purchase order");
  if (mode === "CANCEL" && po.lines.some((l) => l.qtyReceived > 0)) {
    throw new DomainError("PO_HAS_RECEIPTS", "Stock has been received on this order. Close it short instead of cancelling.");
  }
  const status: PoStatus = mode === "CANCEL" ? "CANCELLED" : "CLOSED";
  const lines = po.lines.map((l) => ({ ...l, status: l.status === "RECEIVED" ? l.status : mode === "CANCEL" ? ("CANCELLED" as const) : ("CLOSED" as const) }));
  await c.purchaseOrders.updateOne(
    { _id: po._id },
    {
      $set: { status, lines, updatedAt: new Date() },
      $push: { milestones: { type: status, at: new Date(), by: ctx.user.name, note } },
      $inc: { version: 1 },
    },
  );
  await audit(ctx, { action: `PO_${status}`, entityType: "PURCHASE_ORDER", entityId: po._id, entityCode: po.poNumber, details: { note } });
}

// ---------------------------------------------------------------- import

export interface PoImportRow {
  poNumber: string;
  supplierCode: string;
  itemCode: string;
  qty: number;
  orderDate?: string | null;
  eta?: string | null;
  originCountry?: string | null;
  shippingMode?: string | null;
  incoterms?: string | null;
}

export async function importPos(ctx: Ctx, rows: PoImportRow[]) {
  requirePerm(ctx, "po.manage");
  const c = col(ctx.db);
  const errors: { row: number; error: string }[] = [];
  const created: string[] = [];
  const skipped: string[] = [];
  const groups = new Map<string, { row: number; r: PoImportRow }[]>();
  rows.forEach((r, i) => {
    const key = String(r.poNumber ?? "").trim().toUpperCase();
    if (!key) return errors.push({ row: i + 2, error: "Missing PO number" });
    groups.set(key, [...(groups.get(key) ?? []), { row: i + 2, r }]);
  });
  const suppliers = await c.suppliers.find({}).toArray();
  const items = await c.items.find({}).toArray();
  for (const [poNumber, group] of groups) {
    if (await c.purchaseOrders.findOne({ siteId: ctx.site._id, poNumber })) {
      skipped.push(poNumber);
      continue;
    }
    const first = group[0].r;
    const supplier = suppliers.find((s) => s.code.toUpperCase() === String(first.supplierCode).trim().toUpperCase());
    if (!supplier) {
      errors.push({ row: group[0].row, error: `Unknown supplier code ${first.supplierCode}` });
      continue;
    }
    const lines: { itemId: string; qty: number }[] = [];
    let bad = false;
    for (const { row, r } of group) {
      const item = items.find((it) => it.code.toUpperCase() === String(r.itemCode).trim().toUpperCase());
      if (!item) {
        errors.push({ row, error: `Unknown item code ${r.itemCode}` });
        bad = true;
        continue;
      }
      const qty = Number(r.qty);
      if (!(qty > 0)) {
        errors.push({ row, error: "Quantity must be a number above zero" });
        bad = true;
        continue;
      }
      lines.push({ itemId: item._id.toHexString(), qty });
    }
    if (bad || !lines.length) continue;
    const mode = String(first.shippingMode ?? "").toUpperCase();
    try {
      await createPo(
        ctx,
        {
          poNumber,
          supplierId: supplier._id.toHexString(),
          orderDate: first.orderDate || null,
          eta: first.eta || null,
          originCountry: first.originCountry || null,
          incoterms: first.incoterms || null,
          shippingMode: (["SEA", "AIR", "ROAD", "RAIL"].includes(mode) ? mode : null) as PoInput["shippingMode"],
          lines,
        },
        "IMPORT",
      );
      created.push(poNumber);
    } catch (err) {
      errors.push({ row: group[0].row, error: err instanceof Error ? err.message : "Could not create" });
    }
  }
  return { created, skipped, errors };
}

// ---------------------------------------------------------------- inbound shipments

const SHIP_STATUS_TO_PO: Record<InboundShipmentDoc["status"], PoStatus> = {
  BOOKED: "CONFIRMED",
  IN_TRANSIT: "IN_TRANSIT",
  AT_PORT: "AT_PORT",
  CUSTOMS: "CUSTOMS",
  ARRIVED: "ARRIVED",
};

export interface ShipmentInput {
  mode: InboundShipmentDoc["mode"];
  carrier?: string | null;
  vessel?: string | null;
  containerNo?: string | null;
  billOfLading?: string | null;
  etd?: string | null;
  eta?: string | null;
  poIds: string[];
}

export async function createInboundShipment(ctx: Ctx, input: ShipmentInput): Promise<InboundShipmentDoc> {
  requirePerm(ctx, "po.manage");
  return withTransaction(ctx.db, async (session) => {
    const c = col(ctx.db);
    const poIds = input.poIds.map((id) => toId(id, "Purchase order"));
    const pos = await c.purchaseOrders.find({ _id: { $in: poIds }, siteId: ctx.site._id }, { session }).toArray();
    if (pos.length !== poIds.length) throw notFound("Purchase order");
    const now = new Date();
    const doc: InboundShipmentDoc = {
      _id: new ObjectId(),
      siteId: ctx.site._id,
      code: await codes.inbound(ctx, session),
      mode: input.mode,
      carrier: input.carrier ?? null,
      vessel: input.vessel ?? null,
      containerNo: input.containerNo ?? null,
      billOfLading: input.billOfLading ?? null,
      etd: asDate(input.etd),
      eta: asDate(input.eta),
      status: "BOOKED",
      poIds,
      events: [{ type: "BOOKED", at: now, by: ctx.user.name }],
      createdAt: now,
      updatedAt: now,
    };
    await c.inboundShipments.insertOne(doc, { session });
    for (const po of pos) {
      await c.purchaseOrders.updateOne(
        { _id: po._id },
        {
          $set: { shipmentId: doc._id, shippingMode: input.mode, eta: doc.eta ?? po.eta ?? null, etd: doc.etd ?? po.etd ?? null, status: advance(po.status, "CONFIRMED"), updatedAt: now },
          $push: { milestones: { type: "BOOKED", at: now, by: ctx.user.name, note: `On ${doc.code}${doc.containerNo ? ` (${doc.containerNo})` : ""}` } },
          $inc: { version: 1 },
        },
        { session },
      );
    }
    await audit(ctx, { action: "INBOUND_SHIPMENT_CREATED", entityType: "INBOUND_SHIPMENT", entityId: doc._id, entityCode: doc.code, details: { pos: pos.map((p) => p.poNumber) } }, session);
    return doc;
  });
}

export async function updateInboundShipment(
  ctx: Ctx,
  id: string,
  input: { status: InboundShipmentDoc["status"]; eta?: string | null; note?: string | null },
) {
  requirePerm(ctx, "po.manage");
  await withTransaction(ctx.db, async (session) => {
    const c = col(ctx.db);
    const shp = await c.inboundShipments.findOne({ _id: toId(id, "Shipment"), siteId: ctx.site._id }, { session });
    if (!shp) throw notFound("Shipment");
    const now = new Date();
    const eta = input.eta ? new Date(input.eta) : shp.eta ?? null;
    await c.inboundShipments.updateOne(
      { _id: shp._id },
      { $set: { status: input.status, eta, updatedAt: now }, $push: { events: { type: input.status, at: now, by: ctx.user.name, note: input.note ?? undefined } } },
      { session },
    );
    const pos = await c.purchaseOrders.find({ _id: { $in: shp.poIds } }, { session }).toArray();
    for (const po of pos) {
      await c.purchaseOrders.updateOne(
        { _id: po._id },
        {
          $set: { status: advance(po.status, SHIP_STATUS_TO_PO[input.status]), eta, updatedAt: now },
          $push: { milestones: { type: input.status, at: now, by: ctx.user.name, note: `${shp.code}${input.note ? `: ${input.note}` : ""}` } },
          $inc: { version: 1 },
        },
        { session },
      );
    }
    await audit(ctx, { action: "INBOUND_SHIPMENT_STATUS", entityType: "INBOUND_SHIPMENT", entityId: shp._id, entityCode: shp.code, details: { from: shp.status, to: input.status } }, session);
  });
}
