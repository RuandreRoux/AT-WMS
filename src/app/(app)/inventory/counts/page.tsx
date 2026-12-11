import Link from "next/link";
import { col } from "@/db/collections";
import { Action } from "@/components/forms";
import { Card, fmt, PageHeader, Pill, Table } from "@/components/ui";
import { can } from "@/lib/auth/permissions";
import { pageCtx } from "@/lib/page";
import { InventoryTabs } from "../InventoryTabs";

export const metadata = { title: "Cycle counts" };

export default async function Counts() {
  const ctx = await pageCtx();
  const c = col(ctx.db);
  const [counts, zones] = await Promise.all([
    c.cycleCounts.find({ siteId: ctx.site._id }).sort({ createdAt: -1 }).limit(100).toArray(),
    c.locations.distinct("zone", { siteId: ctx.site._id, active: true }),
  ]);
  return (
    <>
      <PageHeader
        title="Cycle counts"
        subtitle="Blind counts by location. Counters don't see the expected quantity; variances post to the ledger only when a supervisor approves."
        actions={
          can(ctx.user.role, "count") && (
            <Action
              label="New count"
              className="btn btn-primary"
              url="/api/counts"
              title="New cycle count"
              intro={`List the locations to count, separated by spaces or commas. Zones here: ${zones.sort().join(", ")}.`}
              fields={[
                { name: "locationCodes", label: "Locations", type: "textarea", required: true, placeholder: "RM-A-01-1 RM-A-01-2 RM-A-02-1" },
                { name: "blind", label: "Blind count (hide expected quantities)", type: "checkbox", defaultValue: true },
              ]}
              submitLabel="Create"
              redirect="/inventory/counts/{_id}"
            />
          )
        }
      />
      <InventoryTabs current="/inventory/counts" />
      <Card pad={false}>
        <Table head={["Count", "Status", "Locations", "Lines", "Counted", "Created", "Approved"]} empty="No counts yet">
          {counts.map((ct) => (
            <tr key={ct._id.toHexString()}>
              <td>
                <Link className="link mono" href={`/inventory/counts/${ct._id}`}>
                  {ct.code}
                </Link>
                {ct.blind && <span className="ml-1 text-[11px] text-ink-600">blind</span>}
              </td>
              <td>
                <Pill value={ct.status} />
              </td>
              <td className="num">{ct.locationIds.length}</td>
              <td className="num">{ct.lines.length}</td>
              <td className="num">{ct.lines.filter((l) => l.countedQty != null).length}</td>
              <td>
                {ct.createdBy.name}, {fmt.date(ct.createdAt, ctx.site.timezone)}
              </td>
              <td>{ct.approvedBy ? `${ct.approvedBy.name}, ${fmt.date(ct.approvedBy.at, ctx.site.timezone)}` : "-"}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
