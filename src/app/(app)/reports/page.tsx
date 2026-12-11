import { col } from "@/db/collections";
import { Card, PageHeader, Stat, Table } from "@/components/ui";
import { can } from "@/lib/auth/permissions";
import { pageCtxWith } from "@/lib/page";

export const metadata = { title: "Reports" };

const EXPORTS: [string, string, string][] = [
  ["pos", "Purchase order lines", "Every PO line with ordered, received, rejected and outstanding quantities."],
  ["stock", "Stock on hand", "Every LPN in stock with QC status and location."],
  ["lots", "Batches", "All internal AT batches with supplier batch, dates and QC status."],
  ["lpns", "LPNs", "LPN register."],
  ["ledger", "Inventory ledger", "Every stock movement (append-only)."],
  ["inspections", "QC inspections", "Incoming, in-process and FG inspections with decisions and signatures."],
  ["samples", "Sampling logbook", "Retention and test samples with keep-until dates."],
  ["blocked", "Blocked scans", "Every attempt to use stock that was not released."],
  ["shipments", "Shipments", "What was shipped to whom, by batch and LPN."],
  ["locations", "Locations", "Warehouse layout."],
  ["items", "Items", "Item master with DG data and data-quality flags."],
  ["audit", "Audit log", "Who did what, when, from where."],
];

export default async function Reports() {
  const ctx = await pageCtxWith("po.view");
  const c = col(ctx.db);
  const siteId = ctx.site._id;
  const since = new Date(Date.now() - 90 * 86400_000);
  const [insp, receipts, suppliers, blockedBy] = await Promise.all([
    c.inspections.find({ siteId, status: "COMPLETED", createdAt: { $gte: since } }, { projection: { createdAt: 1, decidedBy: 1, decision: 1, concessionReason: 1, supplierName: 1, outcome: 1 } }).toArray(),
    c.receipts.find({ siteId, createdAt: { $gte: since } }, { projection: { createdAt: 1, poId: 1, supplierName: 1, lines: 1 } }).toArray(),
    c.purchaseOrders.find({ siteId, "lines.qtyReceived": { $gt: 0 } }, { projection: { supplierName: 1, eta: 1, milestones: 1, lines: 1 } }).toArray(),
    c.audit.aggregate<{ _id: string; n: number }>([{ $match: { siteId, action: "SCAN_BLOCKED", at: { $gte: since } } }, { $group: { _id: "$details.code", n: { $sum: 1 } } }, { $sort: { n: -1 } }]).toArray(),
  ]);
  const hours = insp.filter((i) => i.decidedBy).map((i) => (i.decidedBy!.at.getTime() - i.createdAt.getTime()) / 3_600_000);
  const avgH = hours.length ? hours.reduce((a, b) => a + b, 0) / hours.length : 0;
  const released = insp.filter((i) => i.decision === "RELEASED").length;
  const concessions = insp.filter((i) => i.decision === "RELEASED" && i.concessionReason).length;
  const rejected = insp.filter((i) => i.decision === "REJECTED").length;

  // Supplier scorecard: receipts, batches, rejects, on-time (first receipt on or before ETA + 1 day).
  const bySup = new Map<string, { batches: number; rejected: number; onTime: number; dated: number }>();
  for (const r of receipts) {
    const s = bySup.get(r.supplierName) ?? { batches: 0, rejected: 0, onTime: 0, dated: 0 };
    s.batches += r.lines.length;
    bySup.set(r.supplierName, s);
  }
  for (const i of insp) {
    const s = i.decision === "REJECTED" && i.supplierName ? bySup.get(i.supplierName) : undefined;
    if (s) s.rejected += 1;
  }
  for (const p of suppliers) {
    const first = p.milestones.find((m) => m.type === "RECEIVED" || m.type === "PARTIALLY_RECEIVED");
    const s = bySup.get(p.supplierName);
    if (s && first && p.eta) {
      s.dated += 1;
      if (first.at.getTime() <= p.eta.getTime() + 86400_000) s.onTime += 1;
    }
  }
  return (
    <>
      <PageHeader title="Reports" subtitle="Last 90 days at this site, and CSV exports of every register." />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Goods receipts" value={receipts.length} hint={`${receipts.reduce((a, r) => a + r.lines.length, 0)} batches`} />
        <Stat label="QC decisions" value={insp.length} />
        <Stat label="Avg time to QC decision" value={`${avgH.toFixed(1)} h`} tone={avgH > 72 ? "warn" : undefined} />
        <Stat label="Released / rejected" value={`${released} / ${rejected}`} hint={`${concessions} under concession`} />
        <Stat label="Blocked scans" value={blockedBy.reduce((a, b) => a + b.n, 0)} tone={blockedBy.length ? "danger" : undefined} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Supplier scorecard (90 days)" pad={false}>
          <Table head={["Supplier", "Batches received", "Rejected", "On time"]} empty="No receipts">
            {[...bySup.entries()].map(([name, s]) => (
              <tr key={name}>
                <td>{name}</td>
                <td className="num">{s.batches}</td>
                <td className={`num ${s.rejected ? "font-semibold text-danger" : ""}`}>{s.rejected}</td>
                <td className="num">{s.dated ? `${Math.round((s.onTime / s.dated) * 100)}%` : "-"}</td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card title="Blocked scans by reason (90 days)" pad={false}>
          <Table head={["Reason", "Count"]} empty="None">
            {blockedBy.map((b) => (
              <tr key={b._id}>
                <td className="mono">{b._id}</td>
                <td className="num">{b.n}</td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card title="CSV exports" className="lg:col-span-2" pad={false}>
          <Table head={["Register", "Contents", ""]}>
            {EXPORTS.filter(([k]) => k !== "audit" || can(ctx.user.role, "audit.view")).map(([k, label, desc]) => (
              <tr key={k}>
                <td className="font-semibold">{label}</td>
                <td className="text-[13px] text-ink-600">{desc}</td>
                <td>
                  <a className="btn btn-sm btn-ghost" download href={`/api/export/${k}`}>
                    Download CSV
                  </a>
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
    </>
  );
}
