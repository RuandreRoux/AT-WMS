/**
 * Traceability, from supplier to customer and back.
 *
 *  Backward: finished goods LPN -> FG batch -> bulk batch in the tank -> raw material LPNs
 *            -> internal AT batches -> supplier batch, supplier, PO, goods receipt, COA.
 *  Forward:  raw material batch -> every bulk and FG batch it went into -> every shipment
 *            and customer, plus finished stock still on hand (the recall report).
 */
import type { ObjectId } from "mongodb";
import { col } from "@/db/collections";
import type { GenealogyDoc, ItemType, LotDoc, ShipmentDoc } from "@/db/types";
import { DomainError, escapeRegex, type Ctx } from "./context";

export interface TraceLot {
  id: string;
  code: string;
  itemCode: string;
  itemName: string;
  itemType: string;
  qcStatus: string;
  origin: string;
  supplierName?: string | null;
  supplierBatch?: string | null;
  poNumber?: string | null;
  receivedAt: string;
  expiryDate?: string | null;
  qty: number;
  uom: string;
  onHand: number;
  productionOrder?: string | null;
}

export interface TraceEdge {
  from: string; // input lot id
  to: string; // output lot id
  qty: number;
  uom: string;
  kind: string;
  refCode: string;
  lpns: string[];
}

export interface TraceResult {
  root: TraceLot;
  lots: TraceLot[];
  edges: TraceEdge[];
  shipments: { code: string; customerName: string; shippedAt: string; lotCode: string; itemCode: string; qty: number; uom: string; lpns: string[] }[];
}

async function lotsById(ctx: Ctx, ids: ObjectId[]): Promise<Map<string, TraceLot>> {
  const c = col(ctx.db);
  const lots = await c.lots.find({ _id: { $in: ids } }).toArray();
  const onHand = await c.lpns
    .aggregate<{ _id: ObjectId; qty: number }>([
      { $match: { lotId: { $in: ids }, status: { $in: ["RECEIVED", "STORED", "STAGED", "IN_PROCESS"] } } },
      { $group: { _id: "$lotId", qty: { $sum: "$qty" } } },
    ])
    .toArray();
  const mos = await c.productionOrders.find({ _id: { $in: lots.map((l) => l.productionOrderId).filter(Boolean) as ObjectId[] } }, { projection: { code: 1 } }).toArray();
  const map = new Map<string, TraceLot>();
  for (const l of lots) map.set(l._id.toHexString(), toTraceLot(l, onHand.find((o) => o._id.equals(l._id))?.qty ?? 0, mos.find((m) => l.productionOrderId?.equals(m._id))?.code));
  return map;
}

function toTraceLot(l: LotDoc, onHand: number, mo?: string): TraceLot {
  return {
    id: l._id.toHexString(),
    code: l.code,
    itemCode: l.itemCode,
    itemName: l.itemName,
    itemType: l.itemType,
    qcStatus: l.qcStatus,
    origin: l.origin,
    supplierName: l.supplierName ?? null,
    supplierBatch: l.supplierBatch ?? null,
    poNumber: l.poNumber ?? null,
    receivedAt: l.receivedAt.toISOString(),
    expiryDate: l.expiryDate ? l.expiryDate.toISOString() : null,
    qty: l.qtyReceived,
    uom: l.uom,
    onHand: Math.round(onHand * 1000) / 1000,
    productionOrder: mo ?? null,
  };
}

function edgesOf(rows: GenealogyDoc[]): TraceEdge[] {
  const map = new Map<string, TraceEdge>();
  for (const g of rows) {
    const key = `${g.inputLotId.toHexString()}>${g.outputLotId.toHexString()}>${g.refCode}`;
    const e = map.get(key) ?? { from: g.inputLotId.toHexString(), to: g.outputLotId.toHexString(), qty: 0, uom: g.uom, kind: g.kind, refCode: g.refCode, lpns: [] };
    e.qty = Math.round((e.qty + g.qty) * 1000) / 1000;
    const lpn = g.kind === "CONSUME" ? g.inputLpnCode : g.outputLpnCode;
    if (lpn && !e.lpns.includes(lpn)) e.lpns.push(lpn);
    map.set(key, e);
  }
  return [...map.values()];
}

export async function trace(ctx: Ctx, lotId: ObjectId, direction: "backward" | "forward"): Promise<TraceResult> {
  const c = col(ctx.db);
  const root = await c.lots.findOne({ _id: lotId });
  if (!root) throw new DomainError("NOT_FOUND", "Batch not found", 404);
  // Walk the genealogy graph in one round trip. ($documents runs a pipeline without a source collection.)
  const [graph] = await ctx.db
    .aggregate<{ edges: GenealogyDoc[] }>([
      { $documents: [{ start: lotId }] },
      {
        $graphLookup: {
          from: "genealogy",
          startWith: "$start",
          connectFromField: direction === "backward" ? "inputLotId" : "outputLotId",
          connectToField: direction === "backward" ? "outputLotId" : "inputLotId",
          as: "edges",
          maxDepth: 20,
        },
      },
    ])
    .toArray();
  const rows = graph?.edges ?? [];
  const ids = new Map<string, ObjectId>([[lotId.toHexString(), lotId]]);
  for (const g of rows) {
    ids.set(g.inputLotId.toHexString(), g.inputLotId);
    ids.set(g.outputLotId.toHexString(), g.outputLotId);
  }
  const lots = await lotsById(ctx, [...ids.values()]);
  let shipments: ShipmentDoc[] = [];
  if (direction === "forward") {
    shipments = await c.shipments.find({ "lpns.lotId": { $in: [...ids.values()] } }).sort({ shippedAt: 1 }).toArray();
  }
  const lotIdSet = new Set(ids.keys());
  return {
    root: lots.get(lotId.toHexString())!,
    lots: [...lots.values()],
    edges: edgesOf(rows),
    shipments: shipments.flatMap((s) => {
      const byLot = new Map<string, { qty: number; lpns: string[]; itemCode: string; lotCode: string; uom: string }>();
      for (const l of s.lpns.filter((x) => lotIdSet.has(x.lotId.toHexString()))) {
        const e = byLot.get(l.lotCode) ?? { qty: 0, lpns: [], itemCode: l.itemCode, lotCode: l.lotCode, uom: l.uom };
        e.qty += l.qty;
        e.lpns.push(l.lpnCode);
        byLot.set(l.lotCode, e);
      }
      return [...byLot.values()].map((e) => ({ code: s.code, customerName: s.customerName, shippedAt: s.shippedAt.toISOString(), ...e }));
    }),
  };
}

export interface SearchHit {
  kind: "LPN" | "LOT" | "SUPPLIER_BATCH" | "PO";
  label: string;
  detail: string;
  lotId: string;
  itemType: ItemType;
}

/** Finds batches from anything printed on a label or document. */
export async function traceSearch(ctx: Ctx, q: string): Promise<SearchHit[]> {
  const c = col(ctx.db);
  const term = q.trim();
  if (term.length < 2) return [];
  const up = term.toUpperCase();
  const hits: SearchHit[] = [];
  const lpn = await c.lpns.findOne({ code: up, siteId: ctx.site._id });
  if (lpn) hits.push({ kind: "LPN", label: lpn.code, detail: `${lpn.itemName} · batch ${lpn.lotCode}`, lotId: lpn.lotId.toHexString(), itemType: lpn.itemType });
  const rx = { $regex: `^${escapeRegex(term)}`, $options: "i" };
  const lots = await c.lots.find({ siteId: ctx.site._id, $or: [{ code: rx }, { supplierBatch: rx }] }).limit(25).toArray();
  for (const l of lots) {
    const bySupplier = l.supplierBatch && l.supplierBatch.toUpperCase().startsWith(up) && !l.code.toUpperCase().startsWith(up);
    hits.push({
      kind: bySupplier ? "SUPPLIER_BATCH" : "LOT",
      label: bySupplier ? `${l.supplierBatch} → ${l.code}` : l.code,
      detail: `${l.itemName}${l.supplierName ? ` · ${l.supplierName}` : ""} · ${l.qcStatus}`,
      lotId: l._id.toHexString(),
      itemType: l.itemType,
    });
  }
  const po = await c.purchaseOrders.findOne({ siteId: ctx.site._id, poNumber: up });
  if (po) {
    const poLots = await c.lots.find({ poId: po._id }).toArray();
    for (const l of poLots) hits.push({ kind: "PO", label: `${po.poNumber} → ${l.code}`, detail: `${l.itemName} · ${l.supplierBatch ?? ""}`, lotId: l._id.toHexString(), itemType: l.itemType });
  }
  const seen = new Set<string>();
  return hits.filter((h) => (seen.has(h.kind + h.lotId) ? false : (seen.add(h.kind + h.lotId), true)));
}
