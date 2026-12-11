import { notFound } from "next/navigation";
import { ObjectId } from "mongodb";
import { col } from "@/db/collections";
import { CountSheet } from "@/components/CountSheet";
import { Action } from "@/components/forms";
import { Card, PageHeader, Pill } from "@/components/ui";
import { can } from "@/lib/auth/permissions";
import { pageCtx } from "@/lib/page";

export default async function CountPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await pageCtx();
  const { id } = await params;
  if (!ObjectId.isValid(id)) notFound();
  const count = await col(ctx.db).cycleCounts.findOne({ _id: new ObjectId(id), siteId: ctx.site._id });
  if (!count) notFound();
  const open = count.status === "OPEN";
  const variances = count.lines.filter((l) => l.countedQty != null && Math.abs((l.countedQty ?? 0) - l.expectedQty) > 1e-9).length;
  const role = ctx.user.role;
  return (
    <>
      <PageHeader
        crumbs={[{ href: "/inventory/counts", label: "Cycle counts" }]}
        title={
          <span className="flex items-center gap-2">
            <span className="mono">{count.code}</span> <Pill value={count.status} />
          </span>
        }
        subtitle={`${count.blind ? "Blind count" : "Count"} of ${count.locationIds.length} locations`}
        actions={
          <>
            {open && can(role, "count") && <Action label="Submit count" className="btn btn-primary" url={`/api/counts/${count._id}/submit`} confirm="Submit? Anything not counted is recorded as not found." />}
            {count.status === "COUNTED" && can(role, "count.approve") && (
              <Action label={`Approve (${variances} variance${variances === 1 ? "" : "s"})`} className="btn btn-primary" url={`/api/counts/${count._id}/approve`} confirm="Approve and post every variance to the ledger?" success="{adjustments} LPNs adjusted" />
            )}
          </>
        }
      />
      <Card>
        <CountSheet
          id={count._id.toHexString()}
          open={open && can(role, "count")}
          blind={count.blind}
          lines={count.lines.map((l) => ({
            locationCode: l.locationCode,
            lpnCode: l.lpnCode ?? null,
            itemCode: l.itemCode ?? null,
            lotCode: l.lotCode ?? null,
            expectedQty: open && count.blind ? null : l.expectedQty,
            countedQty: l.countedQty ?? null,
            found: l.found ?? null,
            unexpected: !!l.unexpected,
          }))}
        />
      </Card>
    </>
  );
}
