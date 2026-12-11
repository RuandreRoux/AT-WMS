import { col } from "@/db/collections";
import { can, type Permission } from "@/lib/auth/permissions";
import { fail, route } from "@/lib/api";
import { csvResponse } from "@/lib/csv";
import type { Ctx } from "@/domain/context";

const d = (x?: Date | null) => (x ? new Date(x).toISOString().slice(0, 10) : "");
const dt = (x?: Date | null) => (x ? new Date(x).toISOString().replace("T", " ").slice(0, 19) : "");
const LIMIT = 50_000;

type Exporter = { perm?: Permission; run: (ctx: Ctx, q: URLSearchParams) => Promise<{ header: string[]; rows: unknown[][] }> };

/** CSV exports for every list (UTF-8 with BOM so Excel opens it cleanly; formula injection is neutralised). */
const EXPORTS: Record<string, Exporter> = {
  pos: {
    perm: "po.view",
    run: async (ctx) => {
      const pos = await col(ctx.db).purchaseOrders.find({ siteId: ctx.site._id }).sort({ eta: 1 }).limit(LIMIT).toArray();
      return {
        header: ["PO", "Status", "Supplier", "Origin", "Mode", "ETD", "ETA", "Line", "Item code", "Item", "Ordered", "Received", "Rejected", "Outstanding", "UOM", "Reference"],
        rows: pos.flatMap((p) => p.lines.map((l) => [p.poNumber, p.status, p.supplierName, p.originCountry, p.shippingMode, d(p.etd), d(p.eta), l.lineNo, l.itemCode, l.itemName, l.qtyOrdered, l.qtyReceived, l.qtyRejected, Math.max(0, l.qtyOrdered - l.qtyReceived), l.uom, p.reference])),
      };
    },
  },
  stock: {
    run: async (ctx) => {
      const lpns = await col(ctx.db).lpns.find({ siteId: ctx.site._id, status: { $in: ["RECEIVED", "STORED", "STAGED"] } }).sort({ itemCode: 1 }).limit(LIMIT).toArray();
      return {
        header: ["Item code", "Item", "Type", "LPN", "AT batch", "Qty", "UOM", "Allocated", "Location", "Status", "QC status", "Holds"],
        rows: lpns.map((l) => [l.itemCode, l.itemName, l.itemType, l.code, l.lotCode, l.qty, l.uom, l.allocatedQty, l.locationCode, l.status, l.qcStatus, l.holdCount]),
      };
    },
  },
  lpns: {
    run: async (ctx, q) => {
      const filter: Record<string, unknown> = { siteId: ctx.site._id };
      if (q.get("qc")) filter.qcStatus = q.get("qc");
      filter.status = q.get("status") || { $in: ["RECEIVED", "STORED", "STAGED"] };
      const lpns = await col(ctx.db).lpns.find(filter).sort({ code: 1 }).limit(LIMIT).toArray();
      return {
        header: ["LPN", "Item code", "Item", "AT batch", "Qty", "UOM", "Container", "Units", "Location", "Status", "QC status", "Holds", "Created"],
        rows: lpns.map((l) => [l.code, l.itemCode, l.itemName, l.lotCode, l.qty, l.uom, l.containerCode, l.units, l.locationCode, l.status, l.qcStatus, l.holdCount, dt(l.createdAt)]),
      };
    },
  },
  lots: {
    run: async (ctx) => {
      const lots = await col(ctx.db).lots.find({ siteId: ctx.site._id }).sort({ receivedAt: -1 }).limit(LIMIT).toArray();
      return {
        header: ["AT batch", "Item code", "Item", "Origin", "Supplier", "Supplier batch", "PO", "Received", "Mfg", "Expiry", "Retest", "Qty", "UOM", "QC status", "COA"],
        rows: lots.map((l) => [l.code, l.itemCode, l.itemName, l.origin, l.supplierName, l.supplierBatch, l.poNumber, d(l.receivedAt), d(l.mfgDate), d(l.expiryDate), d(l.retestDate), l.qtyReceived, l.uom, l.qcStatus, l.coaReceived ? "Y" : "N"]),
      };
    },
  },
  ledger: {
    run: async (ctx, q) => {
      const filter: Record<string, unknown> = { siteId: ctx.site._id };
      if (q.get("type")) filter.type = q.get("type");
      const rows = await col(ctx.db).txns.find(filter).sort({ at: -1 }).limit(LIMIT).toArray();
      return {
        header: ["When (UTC)", "Type", "LPN", "Item", "AT batch", "Qty change", "Qty after", "UOM", "From", "To", "Status from", "Status to", "Reason", "Ref", "Note", "User"],
        rows: rows.map((t) => [dt(t.at), t.type, t.lpnCode, t.itemCode, t.lotCode, t.qtyDelta, t.qtyAfter, t.uom, t.fromLocationCode, t.toLocationCode, t.statusFrom, t.statusTo, t.reasonCode, t.refCode, t.note, t.userName]),
      };
    },
  },
  samples: {
    run: async (ctx) => {
      const rows = await col(ctx.db).samples.find({ siteId: ctx.site._id }).sort({ createdAt: -1 }).limit(LIMIT).toArray();
      return {
        header: ["Sample", "Date", "Type", "Stage", "Item code", "Item", "Financial code", "Supplier", "Supplier batch", "PO", "AT batch", "Amount", "Unit", "Location", "Taken by", "Keep until", "Disposed"],
        rows: rows.map((s) => [s.code, d(s.createdAt), s.type, s.stage, s.itemCode, s.itemName, s.financialCode, s.supplierName, s.supplierBatch, s.poNumber, s.lotCode, s.amount, s.unit, s.locationCode, s.takenBy.name, d(s.retainUntil), d(s.disposedAt)]),
      };
    },
  },
  inspections: {
    run: async (ctx) => {
      const rows = await col(ctx.db).inspections.find({ siteId: ctx.site._id }).sort({ createdAt: -1 }).limit(LIMIT).toArray();
      return {
        header: ["Inspection", "Type", "Created", "Item", "AT batch", "Supplier", "Supplier batch", "PO", "Outcome", "Decision", "Failed checks", "Concession / reason", "Inspected by", "Decided by", "Decided at"],
        rows: rows.map((i) => [i.code, i.type, dt(i.createdAt), i.itemCode, i.lotCode, i.supplierName, i.supplierBatch, i.poNumber, i.outcome, i.decision, i.failures.join("; "), i.concessionReason, i.inspectedBy?.name, i.decidedBy?.name, dt(i.decidedBy?.at)]),
      };
    },
  },
  shipments: {
    run: async (ctx) => {
      const rows = await col(ctx.db).shipments.find({ siteId: ctx.site._id }).sort({ shippedAt: -1 }).limit(LIMIT).toArray();
      return {
        header: ["Shipment", "Shipped (UTC)", "Order", "Customer", "LPN", "Item", "Batch", "Qty", "UOM", "Approved by"],
        rows: rows.flatMap((s) => s.lpns.map((l) => [s.code, dt(s.shippedAt), s.salesOrderCode, s.customerName, l.lpnCode, l.itemCode, l.lotCode, l.qty, l.uom, s.approvedBy.name])),
      };
    },
  },
  blocked: {
    run: async (ctx) => {
      const rows = await col(ctx.db).audit.find({ siteId: ctx.site._id, action: "SCAN_BLOCKED" }).sort({ at: -1 }).limit(LIMIT).toArray();
      return {
        header: ["When (UTC)", "User", "Action", "LPN", "Item", "Batch", "QC status", "Block code", "Message"],
        rows: rows.map((r) => {
          const x = (r.details ?? {}) as Record<string, unknown>;
          return [dt(r.at), r.userName, x.action, r.entityCode, x.itemName, x.lotCode, x.qcStatus, x.code, x.message];
        }),
      };
    },
  },
  audit: {
    perm: "audit.view",
    run: async (ctx) => {
      const rows = await col(ctx.db).audit.find({ $or: [{ siteId: ctx.site._id }, { siteId: null }] }).sort({ at: -1 }).limit(LIMIT).toArray();
      return {
        header: ["When (UTC)", "User", "IP", "Action", "Entity", "Code", "Details"],
        rows: rows.map((r) => [dt(r.at), r.userName, r.ip, r.action, r.entityType, r.entityCode, JSON.stringify(r.details ?? {})]),
      };
    },
  },
  locations: {
    run: async (ctx) => {
      const rows = await col(ctx.db).locations.find({ siteId: ctx.site._id }).sort({ sequence: 1 }).toArray();
      return {
        header: ["Code", "Name", "Zone", "Type", "Aisle", "Rack", "Level", "DG allowed", "Max LPNs", "Capacity", "Pickable", "Blocked", "Active"],
        rows: rows.map((l) => [l.code, l.name, l.zone, l.type, l.aisle, l.rack, l.level, l.dgGroupsAllowed.join(" "), l.maxLpns, l.capacityQty, l.pickable, l.blocked, l.active]),
      };
    },
  },
  items: {
    run: async (ctx) => {
      const rows = await col(ctx.db).items.find({}).sort({ code: 1 }).toArray();
      return {
        header: ["Code", "Name", "Type", "UOM", "SG", "Financial code", "QC required", "Shelf life days", "DG group", "DG class", "UN", "Reorder point", "Flags", "Active"],
        rows: rows.map((i) => [i.code, i.name, i.type, i.baseUom, i.specificGravity, i.financialCode, i.qcRequired, i.shelfLifeDays, i.dgGroup, i.dgClass, i.unNumber, i.reorderPoint, i.dataFlags.join("; "), i.active]),
      };
    },
  },
};

export const GET = route<{ kind: string }>(async ({ ctx }, req, { kind }) => {
  const ex = EXPORTS[kind];
  if (!ex) return fail(404, "Unknown export", "NOT_FOUND");
  if (ex.perm && !can(ctx.user.role, ex.perm)) return fail(403, "You do not have permission to do this", "FORBIDDEN");
  const { header, rows } = await ex.run(ctx, new URL(req.url).searchParams);
  return csvResponse(`${kind}-${ctx.site.code}-${new Date().toISOString().slice(0, 10)}.csv`, header, rows);
});
