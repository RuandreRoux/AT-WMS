import Link from "next/link";
import { col } from "@/db/collections";
import { Card, fmt, PageHeader, Pill, Stat, Table } from "@/components/ui";
import { pageCtxWith, sp } from "@/lib/page";
import { QualityTabs } from "./QualityTabs";

export const metadata = { title: "Quality" };

export default async function Quality({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await pageCtxWith(["qc.inspect", "qc.release", "hold.manage"]);
  const params = await searchParams;
  const done = sp(params, "tab") === "done";
  const c = col(ctx.db);
  const siteId = ctx.site._id;
  const since = new Date(Date.now() - 7 * 86400_000);
  const [inspections, quarantineLots, onHold, blocked, holds, retDue] = await Promise.all([
    c.inspections
      .find({ siteId, status: done ? "COMPLETED" : { $in: ["PENDING", "IN_PROGRESS"] } })
      .sort(done ? { updatedAt: -1 } : { createdAt: 1 })
      .limit(done ? 100 : 300)
      .toArray(),
    c.lots.countDocuments({ siteId, qcStatus: "QUARANTINE" }),
    c.lots.countDocuments({ siteId, qcStatus: "ON_HOLD" }),
    c.audit.countDocuments({ siteId, action: "SCAN_BLOCKED", at: { $gte: since } }),
    c.holds.countDocuments({ siteId, status: "ACTIVE" }),
    c.samples.countDocuments({ siteId, disposedAt: null, retainUntil: { $lte: new Date() } }),
  ]);
  const now = Date.now();
  return (
    <>
      <PageHeader title="Quality" subtitle="Incoming inspections against the QC-INC form. Nothing can be picked, consumed or shipped until QC releases it." />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Batches in quarantine" value={quarantineLots} href="/inventory/lots?qc=QUARANTINE" tone={quarantineLots ? "warn" : undefined} />
        <Stat label="Batches on hold" value={onHold} href="/inventory/lots?qc=ON_HOLD" tone={onHold ? "danger" : undefined} />
        <Stat label="Active holds" value={holds} href="/quality/holds" />
        <Stat label="Blocked scans (7 days)" value={blocked} href="/quality/blocked" tone={blocked ? "danger" : undefined} />
        <Stat label="Samples due for disposal" value={retDue} href="/quality/samples?tab=due" />
      </div>
      <QualityTabs current={done ? "/quality?tab=done" : "/quality"} counts={{ queue: done ? undefined : inspections.length, blocked, holds }} />
      <Card pad={false}>
        <Table head={["Inspection", "Item", "AT batch", "Supplier / batch", "PO", "Qty", done ? "Decision" : "Waiting", "Status", ""]} empty={done ? "No completed inspections" : "The queue is empty"}>
          {inspections.map((i) => {
            const waitDays = (now - i.createdAt.getTime()) / 86400_000;
            return (
              <tr key={i._id.toHexString()}>
                <td>
                  <Link className="link mono" href={`/quality/inspections/${i._id}`}>
                    {i.code}
                  </Link>
                  <div className="text-[11px] text-ink-600">{i.type}</div>
                </td>
                <td>
                  {i.itemName}
                  <div className="mono text-[11px] text-ink-600">{i.itemCode}</div>
                </td>
                <td className="mono">{i.lotCode}</td>
                <td>
                  {i.supplierName ?? "-"}
                  <div className="mono text-[11px] text-ink-600">{i.supplierBatch}</div>
                </td>
                <td className="mono">{i.poNumber ?? "-"}</td>
                <td className="num">{fmt.qty(i.qty, i.uom)}</td>
                <td>
                  {done ? (
                    <>
                      <Pill value={i.decision} />
                      {i.concessionReason && i.decision === "RELEASED" && <Pill value="CONCESSION" tone="warn" />}
                    </>
                  ) : (
                    <span className={waitDays > 3 ? "font-semibold text-danger" : waitDays > 1 ? "font-semibold text-[#8a5800]" : ""}>{fmt.ago(i.createdAt)}</span>
                  )}
                </td>
                <td>
                  <Pill value={i.outcome} tone={i.outcome === "PASS" ? "ok" : i.outcome === "FAIL" ? "danger" : "muted"} />
                </td>
                <td>
                  <Link className="btn btn-sm btn-ghost" href={`/quality/inspections/${i._id}`}>
                    {done ? "View" : "Inspect"}
                  </Link>
                </td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </>
  );
}
