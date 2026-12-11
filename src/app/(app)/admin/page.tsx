import Link from "next/link";
import { col } from "@/db/collections";
import { Card, PageHeader, Stat } from "@/components/ui";
import { pageCtxWith } from "@/lib/page";
import { AdminTabs } from "./AdminTabs";

export const metadata = { title: "Admin" };

export default async function Admin() {
  const ctx = await pageCtxWith(["master.manage", "users.manage", "spec.manage"]);
  const c = col(ctx.db);
  const [sites, locations, items, flagged, suppliers, customers, users, specs, migrations] = await Promise.all([
    c.sites.countDocuments({ active: true }),
    c.locations.countDocuments({ siteId: ctx.site._id, active: true }),
    c.items.countDocuments({ active: true }),
    c.items.countDocuments({ active: true, "dataFlags.0": { $exists: true } }),
    c.suppliers.countDocuments({ active: true }),
    c.customers.countDocuments({ active: true }),
    c.users.countDocuments({ active: true }),
    c.qcSpecs.countDocuments({ status: "DRAFT" }),
    c.migrations.find({}).sort({ appliedAt: -1 }).limit(5).toArray(),
  ]);
  return (
    <>
      <PageHeader title="Admin" subtitle="Master data shared by all sites (items, specs, suppliers, customers) and data for this site (locations, settings)." />
      <AdminTabs current="/admin" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Sites" value={sites} href="/admin/sites" />
        <Stat label={`Locations at ${ctx.site.code}`} value={locations} href="/admin/locations" />
        <Stat label="Items" value={items} href="/admin/items" hint={flagged ? `${flagged} flagged for cleanup` : undefined} tone={flagged ? "warn" : undefined} />
        <Stat label="Spec drafts awaiting approval" value={specs} href="/quality/specs" />
        <Stat label="Suppliers" value={suppliers} href="/admin/suppliers" />
        <Stat label="Customers" value={customers} href="/admin/customers" />
        <Stat label="Active users" value={users} href="/admin/users" />
      </div>
      <Card title="Database" className="mt-4">
        <p className="text-[13px] text-ink-600">Schema validators and indexes are applied by migrations. Latest:</p>
        <ul className="mt-2 space-y-1 text-[13px]">
          {migrations.map((m) => (
            <li key={m._id}>
              <span className="mono">{m._id}</span> · {m.description} · {m.appliedAt.toISOString().slice(0, 10)}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[13px]">
          Audit trail: <Link className="link" href="/audit">audit log</Link>.
        </p>
      </Card>
    </>
  );
}
