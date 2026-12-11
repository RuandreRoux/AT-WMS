/**
 * Outbound: sales orders for finished goods, FEFO allocation of RELEASED stock only, picking
 * to the dispatch bay, and the dispatch quality check before the truck leaves:
 * correct product, batch and quantity; labels; packaging; photographs; supervisor approval.
 */
import { ObjectId } from "mongodb";
import { withTransaction } from "@/db/client";
import { col } from "@/db/collections";
import type { SalesOrderDoc, ShipmentDoc, SoLine } from "@/db/types";
import { codes } from "./codes";
import { audit, DomainError, ledger, notFound, requirePerm, round3, stamp, type Ctx } from "./context";
import { allocateToTasks, cancelPickTaskInTxn } from "./picking";
import { evaluateGate } from "./qc-gate";
import { eSign } from "./qc";

const oid = (id: string, what: string) => {
  if (!ObjectId.isValid(id)) throw notFound(what);
  return new ObjectId(id);
};

export const DISPATCH_CHECKS = [
  { key: "correctProduct", label: "Correct product selected" },
  { key: "correctBatch", label: "Correct batch identified" },
  { key: "correctQty", label: "Correct quantity confirmed" },
  { key: "labelsLegible", label: "Labels legible and batch numbers correct" },
  { key: "packagingIntact", label: "Containers undamaged, caps and seals intact" },
  { key: "noLeaks", label: "No leakage detected" },
  { key: "photosTaken", label: "Photographs taken (labels, pallet, loaded vehicle)" },
  { key: "documentsReady", label: "Delivery documentation complete" },
] as const;

export async function createSalesOrder(
  ctx: Ctx,
  input: { customerId: string; customerRef?: string | null; requiredDate?: string | null; lines: { itemId: string; qty: number }[] },
): Promise<SalesOrderDoc> {
  requirePerm(ctx, "ship");
  const c = col(ctx.db);
  const customer = await c.customers.findOne({ _id: oid(input.customerId, "Customer") });
  if (!customer || !customer.active) throw notFound("Customer");
  if (!input.lines.length) throw new DomainError("NO_LINES", "Add at least one line");
  const items = await c.items.find({ _id: { $in: input.lines.map((l) => oid(l.itemId, "Item")) } }).toArray();
  const lines: SoLine[] = input.lines.map((l, i) => {
    const item = items.find((it) => it._id.equals(oid(l.itemId, "Item")));
    if (!item || item.type !== "FG") throw new DomainError("NOT_FG", `Line ${i + 1}: choose a finished product`);
    if (!(l.qty > 0)) throw new DomainError("BAD_QTY", `Line ${i + 1}: quantity must be above zero`);
    return { lineNo: i + 1, itemId: item._id, itemCode: item.code, itemName: item.name, qty: round3(l.qty), uom: item.baseUom, allocatedQty: 0, pickedQty: 0, shippedQty: 0 };
  });
  const dispatch = await c.locations.findOne({ siteId: ctx.site._id, type: "DISPATCH", active: true }, { sort: { sequence: 1 } });
  const now = new Date();
  const so: SalesOrderDoc = {
    _id: new ObjectId(),
    siteId: ctx.site._id,
    code: await codes.so(ctx),
    customerId: customer._id,
    customerName: customer.name,
    customerRef: input.customerRef ?? null,
    requiredDate: input.requiredDate ? new Date(input.requiredDate) : null,
    status: "OPEN",
    lines,
    dispatchLocationId: dispatch?._id ?? null,
    createdBy: stamp(ctx, now),
    createdAt: now,
    updatedAt: now,
    version: 0,
  };
  await c.salesOrders.insertOne(so);
  await audit(ctx, { action: "SO_CREATED", entityType: "SALES_ORDER", entityId: so._id, entityCode: so.code, details: { customer: customer.name, lines: lines.length } });
  return so;
}

export async function allocateSalesOrder(ctx: Ctx, id: string) {
  requirePerm(ctx, "ship");
  return withTransaction(ctx.db, async (session) => {
    const c = col(ctx.db);
    const so = await c.salesOrders.findOne({ _id: oid(id, "Sales order"), siteId: ctx.site._id }, { session });
    if (!so) throw notFound("Sales order");
    if (!["OPEN", "ALLOCATED", "PICKING"].includes(so.status)) throw new DomainError("SO_STATE", `Order is ${so.status.toLowerCase()}`);
    const dispatch = so.dispatchLocationId ? await c.locations.findOne({ _id: so.dispatchLocationId }, { session }) : null;
    if (!dispatch) throw new DomainError("NO_DISPATCH", "Set up a dispatch location first");
    const lines = so.lines.map((l) => ({ ...l }));
    const shortages: { itemCode: string; short: number }[] = [];
    for (const line of lines) {
      const need = round3(line.qty - line.allocatedQty);
      if (need <= 0) continue;
      const r = await allocateToTasks(
        ctx,
        { refType: "SALES_ORDER", refId: so._id, refCode: so.code, lineNo: line.lineNo, itemId: line.itemId, itemCode: line.itemCode, itemName: line.itemName, qty: need, uom: line.uom, toLocationId: dispatch._id, toLocationCode: dispatch.code },
        session,
      );
      line.allocatedQty = round3(line.allocatedQty + r.allocated);
      if (r.short > 0) shortages.push({ itemCode: line.itemCode, short: r.short });
    }
    const any = lines.some((l) => l.allocatedQty > 0);
    await c.salesOrders.updateOne(
      { _id: so._id, version: so.version },
      { $set: { lines, status: any ? (so.status === "OPEN" ? "ALLOCATED" : so.status) : so.status, updatedAt: new Date() }, $inc: { version: 1 } },
      { session },
    );
    await audit(ctx, { action: "SO_ALLOCATED", entityType: "SALES_ORDER", entityId: so._id, entityCode: so.code, details: { shortages } }, session);
    return { shortages };
  });
}

export async function shipSalesOrder(
  ctx: Ctx,
  id: string,
  input: { checklist: Record<string, boolean>; carrier?: string | null; vehicleRef?: string | null; password: string },
): Promise<ShipmentDoc> {
  requirePerm(ctx, "ship.approve");
  await eSign(ctx, input.password);
  const missing = DISPATCH_CHECKS.filter((ch) => input.checklist[ch.key] !== true);
  if (missing.length) throw new DomainError("CHECKLIST", `Complete the dispatch checks: ${missing.map((m) => m.label).join("; ")}`, 409);
  return withTransaction(ctx.db, async (session) => {
    const c = col(ctx.db);
    const so = await c.salesOrders.findOne({ _id: oid(id, "Sales order"), siteId: ctx.site._id }, { session });
    if (!so) throw notFound("Sales order");
    if (so.status === "SHIPPED" || so.status === "CANCELLED") throw new DomainError("SO_STATE", `Order is ${so.status.toLowerCase()}`);
    const lpns = await c.lpns.find({ "reservedFor.refId": so._id, status: "STAGED" }, { session }).toArray();
    if (!lpns.length) throw new DomainError("NOTHING_PICKED", "Nothing has been picked for this order yet", 409);
    // Final QC gate on every pallet going on the truck.
    const lots = await c.lots.find({ _id: { $in: lpns.map((l) => l.lotId) } }, { session }).toArray();
    for (const lpn of lpns) {
      const lot = lots.find((l) => l._id.equals(lpn.lotId))!;
      const g = evaluateGate({ lpn, lot }, { siteId: ctx.site._id, action: "SHIP" });
      if (!g.ok) {
        await audit(ctx, { action: "SCAN_BLOCKED", entityType: "LPN", entityId: lpn._id, entityCode: lpn.code, details: { code: g.code, message: g.message, action: "SHIP", lotCode: lot.code, qcStatus: lot.qcStatus } }).catch(() => {});
        throw new DomainError(g.code, g.message, 409, { lpnCode: lpn.code });
      }
    }
    const now = new Date();
    const shipment: ShipmentDoc = {
      _id: new ObjectId(),
      siteId: ctx.site._id,
      code: await codes.shipment(ctx, session),
      salesOrderId: so._id,
      salesOrderCode: so.code,
      customerId: so.customerId,
      customerName: so.customerName,
      carrier: input.carrier ?? null,
      vehicleRef: input.vehicleRef ?? null,
      lpns: lpns.map((l) => ({ lpnId: l._id, lpnCode: l.code, itemId: l.itemId, itemCode: l.itemCode, lotId: l.lotId, lotCode: l.lotCode, qty: l.qty, uom: l.uom })),
      checklist: input.checklist,
      approvedBy: stamp(ctx, now),
      shippedBy: stamp(ctx, now),
      shippedAt: now,
      createdAt: now,
    };
    await c.shipments.insertOne(shipment, { session });
    await c.lpns.updateMany({ _id: { $in: lpns.map((l) => l._id) } }, { $set: { status: "SHIPPED", allocatedQty: 0, updatedAt: now }, $inc: { version: 1 } }, { session });
    await ledger(
      ctx,
      lpns.map((l) => ({ type: "SHIP" as const, lpnId: l._id, lpnCode: l.code, lotId: l.lotId, lotCode: l.lotCode, itemId: l.itemId, itemCode: l.itemCode, qtyDelta: -l.qty, qtyAfter: 0, uom: l.uom, fromLocationId: l.locationId, fromLocationCode: l.locationCode, statusFrom: "STAGED", statusTo: "SHIPPED", refType: "SHIPMENT", refId: shipment._id, refCode: shipment.code, note: so.customerName })),
      session,
    );
    const lines = so.lines.map((line) => ({
      ...line,
      shippedQty: round3(line.shippedQty + lpns.filter((l) => l.itemId.equals(line.itemId)).reduce((s, l) => s + l.qty, 0)),
    }));
    const open = await c.tasks.find({ refId: so._id, type: "PICK", status: { $in: ["OPEN", "IN_PROGRESS"] } }, { session }).toArray();
    for (const t of open) await cancelPickTaskInTxn(ctx, t, session);
    await c.salesOrders.updateOne({ _id: so._id }, { $set: { lines, status: "SHIPPED", updatedAt: now }, $inc: { version: 1 } }, { session });
    await audit(ctx, { action: "SHIPPED", entityType: "SALES_ORDER", entityId: so._id, entityCode: so.code, details: { shipment: shipment.code, lpns: lpns.length, signature: "PASSWORD" } }, session);
    return shipment;
  });
}

/** Cancels an order that has not shipped: open picks are cancelled and staged stock is freed. */
export async function cancelSalesOrder(ctx: Ctx, id: string, input: { reason: string }) {
  requirePerm(ctx, "ship");
  if (!input.reason?.trim()) throw new DomainError("REASON", "Give a reason");
  await withTransaction(ctx.db, async (session) => {
    const c = col(ctx.db);
    const so = await c.salesOrders.findOne({ _id: oid(id, "Sales order"), siteId: ctx.site._id }, { session });
    if (!so) throw notFound("Sales order");
    if (so.status === "SHIPPED" || so.status === "CANCELLED") throw new DomainError("SO_STATE", `Order is ${so.status.toLowerCase()}`);
    const open = await c.tasks.find({ refId: so._id, type: "PICK", status: { $in: ["OPEN", "IN_PROGRESS"] } }, { session }).toArray();
    for (const t of open) await cancelPickTaskInTxn(ctx, t, session);
    await c.lpns.updateMany(
      { "reservedFor.refId": so._id, status: "STAGED" },
      { $set: { status: "STORED", reservedFor: null, allocatedQty: 0, updatedAt: new Date() }, $inc: { version: 1 } },
      { session },
    );
    await c.salesOrders.updateOne({ _id: so._id }, { $set: { status: "CANCELLED", updatedAt: new Date() }, $inc: { version: 1 } }, { session });
    await audit(ctx, { action: "SO_CANCELLED", entityType: "SALES_ORDER", entityId: so._id, entityCode: so.code, details: { reason: input.reason } }, session);
  });
}
