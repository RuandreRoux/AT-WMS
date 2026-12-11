import Link from "next/link";
import { col } from "@/db/collections";
import { Action } from "@/components/forms";
import { Card, fmt, PageHeader, Pill, Table, Tabs } from "@/components/ui";
import { can } from "@/lib/auth/permissions";
import { pageCtxWith, sp } from "@/lib/page";

export const metadata = { title: "Production" };

const ACTIVE = ["RELEASED", "IN_PROGRESS", "MIXED", "VERIFIED", "FILLING"];

export default async function Production({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await pageCtxWith(["production.plan", "production.execute", "production.verify"]);
  const tab = sp(await searchParams, "tab") || "active";
  const c = col(ctx.db);
  const siteId = ctx.site._id;
  const status = tab === "planned" ? ["PLANNED"] : tab === "done" ? ["COMPLETED", "CANCELLED"] : ACTIVE;
  const [orders, recipes, tanks, stagings, tankStock] = await Promise.all([
    c.productionOrders.find({ siteId, status: { $in: status as never[] } }).sort(tab === "done" ? { updatedAt: -1 } : { plannedDate: 1 }).limit(200).toArray(),
    c.recipes.find({ status: "APPROVED" }).sort({ code: 1 }).toArray(),
    c.locations.find({ siteId, type: "TANK", active: true }).sort({ sequence: 1 }).toArray(),
    c.locations.find({ siteId, type: "STAGING", active: true }).sort({ sequence: 1 }).toArray(),
    c.lpns.find({ siteId, status: { $in: ["STORED", "RECEIVED", "STAGED"] }, locationCode: { $regex: "^TNK" } }).toArray(),
  ]);
  const busyTanks = await c.productionOrders.find({ siteId, status: { $in: ACTIVE as never[] } }, { projection: { code: 1, tankCode: 1, status: 1, productItemName: 1 } }).toArray();
  const counts = await c.productionOrders.aggregate<{ _id: string; n: number }>([{ $match: { siteId } }, { $group: { _id: "$status", n: { $sum: 1 } } }]).toArray();
  const n = (s: string[]) => counts.filter((x) => s.includes(x._id)).reduce((a, x) => a + x.n, 0);
  const tz = ctx.site.timezone;
  return (
    <>
      <PageHeader
        title="Production"
        subtitle="Production orders blend released raw materials in a tank into a bulk batch, then fill it into cans, drums or IBCs."
        actions={
          <>
            <Link className="btn btn-ghost" href="/production/recipes">
              Recipes
            </Link>
            {can(ctx.user.role, "production.plan") && (
              <Action
                label="New production order"
                className="btn btn-primary"
                url="/api/production"
                title="New production order"
                fields={[
                  { name: "recipeId", label: "Recipe", type: "select", required: true, options: recipes.map((r) => ({ value: r._id.toHexString(), label: `${r.code} v${r.version} - ${r.name} (${r.batchSize} ${r.batchUom} batch)` })) },
                  { name: "plannedQty", label: "Batch size (recipe unit)", type: "number", required: true, step: "any", min: 0 },
                  { name: "tankCode", label: "Tank", type: "select", required: true, options: tanks.map((t) => ({ value: t.code, label: `${t.code} ${t.capacityQty ? `(${t.capacityQty.toLocaleString("en-AU")} L)` : ""}${busyTanks.some((b) => b.tankCode === t.code) ? " - in use" : ""}` })) },
                  { name: "stagingCode", label: "Staging area", type: "select", options: stagings.map((s) => ({ value: s.code, label: s.code })), defaultValue: stagings[0]?.code },
                  { name: "plannedDate", label: "Planned date", type: "date", defaultValue: new Date().toISOString().slice(0, 10) },
                  { name: "notes", label: "Notes", type: "textarea" },
                ]}
                submitLabel="Create"
                redirect="/production/{_id}"
              />
            )}
          </>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tanks.map((t) => {
          const mo = busyTanks.find((b) => b.tankCode === t.code);
          const vol = tankStock.filter((l) => l.locationCode === t.code).reduce((a, l) => a + l.qty, 0);
          const pct = t.capacityQty ? Math.min(100, Math.round((vol / t.capacityQty) * 100)) : 0;
          return (
            <Link key={t.code} href={mo ? `/production/${mo._id}` : `/inventory/locations/${t.code}`} className="card block p-3 hover:border-brand">
              <div className="flex items-center justify-between">
                <span className="mono font-bold">{t.code}</span>
                {mo ? <Pill value={mo.status} /> : <Pill value="FREE" tone="ok" />}
              </div>
              <div className="mt-2 h-16 overflow-hidden rounded-md border border-ink-200 bg-ink-50">
                <div className="h-full bg-sea/70" style={{ width: `${pct}%` }} />
              </div>
              <div className="mt-1 text-[12px] text-ink-600">
                {vol ? `${Math.round(vol).toLocaleString("en-AU")} L` : "Empty"} {t.capacityQty ? `/ ${t.capacityQty.toLocaleString("en-AU")} L` : ""}
              </div>
              {mo && <div className="truncate text-[12px] font-semibold">{mo.productItemName}</div>}
            </Link>
          );
        })}
      </div>
      <Tabs
        current={`/production?tab=${tab}`}
        tabs={[
          { href: "/production?tab=active", label: "In progress", count: n(ACTIVE) },
          { href: "/production?tab=planned", label: "Planned", count: n(["PLANNED"]) },
          { href: "/production?tab=done", label: "Completed" },
        ]}
      />
      <Card pad={false}>
        <Table head={["Order", "Product", "Recipe", "Batch", "Tank", "Planned", "Bulk batch", "Status", "Shortages"]} empty="No orders">
          {orders.map((o) => (
            <tr key={o._id.toHexString()}>
              <td>
                <Link className="link mono" href={`/production/${o._id}`}>
                  {o.code}
                </Link>
              </td>
              <td>{o.productItemName}</td>
              <td className="mono text-[12px]">
                {o.recipeCode} v{o.recipeVersion}
              </td>
              <td className="num">{fmt.qty(o.actualQty ?? o.plannedQty, o.uom)}</td>
              <td className="mono">{o.tankCode}</td>
              <td>{fmt.date(o.plannedDate, tz)}</td>
              <td className="mono">{o.bulkLotCode ?? "-"}</td>
              <td>
                <Pill value={o.status} />
              </td>
              <td className="text-[12px] text-danger">{o.shortages.map((s) => `${s.itemCode} ${s.short} ${s.uom}`).join(", ")}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
