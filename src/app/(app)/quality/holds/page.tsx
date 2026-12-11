import { col } from "@/db/collections";
import { Action } from "@/components/forms";
import { Card, fmt, PageHeader, Pill, Table } from "@/components/ui";
import { can } from "@/lib/auth/permissions";
import { pageCtxWith, sp } from "@/lib/page";
import { QualityTabs } from "../QualityTabs";

export const metadata = { title: "Holds" };

export default async function Holds({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await pageCtxWith(["qc.inspect", "qc.release", "hold.manage"]);
  const all = sp(await searchParams, "tab") === "all";
  const c = col(ctx.db);
  const [holds, reasons] = await Promise.all([
    c.holds.find({ siteId: ctx.site._id, ...(all ? {} : { status: "ACTIVE" }) }).sort({ createdAt: -1 }).limit(300).toArray(),
    c.reasonCodes.find({ category: "HOLD", active: true }).toArray(),
  ]);
  const manage = can(ctx.user.role, "hold.manage");
  const tz = ctx.site.timezone;
  return (
    <>
      <PageHeader
        title="Holds"
        subtitle="A hold blocks a batch, an LPN or a whole location from being used, on top of its QC status. Several holds can be active at once; all must be released."
        actions={
          manage && (
            <Action
              label="Place hold"
              className="btn btn-primary"
              url="/api/holds"
              submitLabel="Place hold"
              fields={[
                { name: "targetType", label: "Hold a", type: "select", required: true, defaultValue: "LOT", options: [{ value: "LOT", label: "Batch (all its LPNs)" }, { value: "LPN", label: "Single LPN" }, { value: "LOCATION", label: "Location" }] },
                { name: "code", label: "Code (scan or type)", type: "text", required: true, upper: true, placeholder: "AUDB-R-... / LPN-... / RM-A-01-1" },
                { name: "reasonCode", label: "Reason", type: "select", required: true, options: reasons.map((r) => ({ value: r.code, label: r.description })) },
                { name: "note", label: "Note", type: "textarea" },
              ]}
              success="Hold placed on {targetCode}"
            />
          )
        }
      />
      <QualityTabs current="/quality/holds" />
      <div className="mb-3 flex gap-2 text-[13px]">
        <a className={`pill ${all ? "pill-muted" : "pill-info"}`} href="/quality/holds">Active</a>
        <a className={`pill ${all ? "pill-info" : "pill-muted"}`} href="/quality/holds?tab=all">All</a>
      </div>
      <Card pad={false}>
        <Table head={["On", "Code", "Reason", "Note", "Placed", "Status", ""]} empty="No active holds">
          {holds.map((h) => (
            <tr key={h._id.toHexString()}>
              <td>{h.targetType}</td>
              <td className="mono">{h.targetCode}</td>
              <td>{reasons.find((r) => r.code === h.reasonCode)?.description ?? h.reasonCode}</td>
              <td className="text-[12px]">{h.note}</td>
              <td className="text-[12px]">
                {h.placedBy.name}
                <div>{fmt.dateTime(h.createdAt, tz)}</div>
              </td>
              <td>
                <Pill value={h.status} tone={h.status === "ACTIVE" ? "danger" : "muted"} />
                {h.releasedBy && (
                  <div className="text-[11px] text-ink-600">
                    {h.releasedBy.name}: {h.releaseNote}
                  </div>
                )}
              </td>
              <td>
                {manage && h.status === "ACTIVE" && (
                  <Action label="Release" className="btn btn-sm btn-ghost" url={`/api/holds/${h._id}/release`} submitLabel="Release hold" fields={[{ name: "note", label: "Why can it be released?", type: "textarea", required: true }]} />
                )}
              </td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
