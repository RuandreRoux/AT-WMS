import Link from "next/link";
import { notFound } from "next/navigation";
import { col } from "@/db/collections";
import { Action } from "@/components/forms";
import { Card, fmt, KV, PageHeader, Pill, Table } from "@/components/ui";
import { can } from "@/lib/auth/permissions";
import { pageCtx } from "@/lib/page";

export default async function LocationPage({ params }: { params: Promise<{ code: string }> }) {
  const ctx = await pageCtx();
  const code = decodeURIComponent((await params).code).toUpperCase();
  const c = col(ctx.db);
  const loc = await c.locations.findOne({ siteId: ctx.site._id, code });
  if (!loc) notFound();
  const [lpns, holds, holdReasons] = await Promise.all([
    c.lpns.find({ locationId: loc._id, status: { $in: ["RECEIVED", "STORED", "STAGED"] } }).sort({ code: 1 }).toArray(),
    c.holds.find({ targetId: loc._id, status: "ACTIVE" }).toArray(),
    c.reasonCodes.find({ category: "HOLD", active: true }).toArray(),
  ]);
  const total = Math.round(lpns.reduce((a, l) => a + l.qty, 0) * 1000) / 1000;
  return (
    <>
      <PageHeader
        crumbs={[{ href: "/inventory/locations", label: "Locations" }]}
        title={
          <span className="flex items-center gap-2">
            <span className="mono">{loc.code}</span> <Pill value={loc.type} tone="muted" /> {loc.blocked && <Pill value="BLOCKED" tone="danger" />}
          </span>
        }
        subtitle={loc.name}
        actions={
          <>
            <a className="btn btn-ghost" href={`/print/labels?location=${loc.code}`} target="_blank" rel="noreferrer">
              Label
            </a>
            {can(ctx.user.role, "hold.manage") && (
              <Action
                label="Hold location"
                danger
                url="/api/holds"
                body={{ targetType: "LOCATION", code: loc.code }}
                fields={[
                  { name: "reasonCode", label: "Reason", type: "select", required: true, options: holdReasons.map((r) => ({ value: r.code, label: r.description })) },
                  { name: "note", label: "Note", type: "text" },
                ]}
                submitLabel="Place hold"
              />
            )}
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Location">
          <KV
            items={[
              ["Zone", loc.zone],
              ["Aisle / rack / level", [loc.aisle, loc.rack, loc.level].filter(Boolean).join(" / ") || null],
              ["DG allowed", loc.dgGroupsAllowed.length ? loc.dgGroupsAllowed.join(", ") : "General goods only"],
              ["Max LPNs", loc.maxLpns],
              ["Capacity", loc.capacityQty ? `${loc.capacityQty.toLocaleString("en-AU")} L` : null],
              ["Pickable", loc.pickable ? "Yes" : "No"],
              ["Active holds", holds.length ? holds.map((h) => h.reasonCode).join(", ") : null],
              ["In it now", `${lpns.length} LPNs`],
            ]}
          />
        </Card>
        <Card title="Contents" className="lg:col-span-2" pad={false}>
          <Table head={["LPN", "Item", "Batch", "Qty", "Status", "QC"]} empty="Empty">
            {lpns.map((l) => (
              <tr key={l._id.toHexString()}>
                <td>
                  <Link className="link mono" href={`/inventory/lpns/${l.code}`}>
                    {l.code}
                  </Link>
                </td>
                <td>{l.itemName}</td>
                <td className="mono">{l.lotCode}</td>
                <td className="num">{fmt.qty(l.qty, l.uom)}</td>
                <td>
                  <Pill value={l.status} />
                </td>
                <td>
                  <Pill value={l.qcStatus} />
                </td>
              </tr>
            ))}
          </Table>
          {loc.type === "TANK" && lpns.length > 0 && <p className="p-3 text-[13px]">Tank volume: {fmt.qty(total, lpns[0].uom)}{loc.capacityQty ? ` of ${loc.capacityQty.toLocaleString("en-AU")} L (${Math.round((total / loc.capacityQty) * 100)}%)` : ""}</p>}
        </Card>
      </div>
    </>
  );
}
