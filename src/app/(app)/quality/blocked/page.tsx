import Link from "next/link";
import { col } from "@/db/collections";
import { Card, fmt, PageHeader, Pill, Table } from "@/components/ui";
import { pageCtxWith } from "@/lib/page";
import { QualityTabs } from "../QualityTabs";

export const metadata = { title: "Blocked scans" };

export default async function Blocked() {
  const ctx = await pageCtxWith(["qc.inspect", "qc.release", "hold.manage"]);
  const rows = await col(ctx.db).audit.find({ siteId: ctx.site._id, action: "SCAN_BLOCKED" }).sort({ at: -1 }).limit(300).toArray();
  return (
    <>
      <PageHeader title="Blocked scans" subtitle="Every time someone tried to pick, stage, consume or ship stock that is not released. The QC gate refused each one." />
      <QualityTabs current="/quality/blocked" />
      <Card pad={false}>
        <Table head={["When", "Who", "Tried to", "LPN", "Item", "Batch", "Status", "Reason"]} empty="No blocked scans. Good.">
          {rows.map((r) => {
            const d = (r.details ?? {}) as Record<string, string>;
            return (
              <tr key={r._id.toHexString()}>
                <td>{fmt.dateTime(r.at, ctx.site.timezone)}</td>
                <td>{r.userName}</td>
                <td>{d.action}</td>
                <td>
                  <Link className="link mono" href={`/inventory/lpns/${r.entityCode}`}>
                    {r.entityCode}
                  </Link>
                </td>
                <td>{d.itemName}</td>
                <td className="mono">{d.lotCode}</td>
                <td>
                  <Pill value={d.qcStatus} />
                </td>
                <td>
                  <Pill value={d.code} tone="danger" />
                  <div className="text-[12px] text-ink-600">{d.message}</div>
                </td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </>
  );
}
