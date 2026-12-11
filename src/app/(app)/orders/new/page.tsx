import { col } from "@/db/collections";
import { PoForm } from "@/components/PoForm";
import { Card, PageHeader } from "@/components/ui";
import { pageCtxWith } from "@/lib/page";

export const metadata = { title: "New purchase order" };

export default async function NewPo() {
  const ctx = await pageCtxWith("po.manage");
  const c = col(ctx.db);
  const [suppliers, items] = await Promise.all([
    c.suppliers.find({ active: true }).sort({ name: 1 }).toArray(),
    c.items.find({ active: true, type: { $in: ["RAW", "PACKAGING"] } }).sort({ code: 1 }).toArray(),
  ]);
  return (
    <>
      <PageHeader crumbs={[{ href: "/orders", label: "Open orders" }]} title="New purchase order" />
      <Card>
        <PoForm
          suppliers={suppliers.map((s) => ({ id: s._id.toHexString(), code: s.code, name: s.name, status: s.status, country: s.country ?? null }))}
          items={items.map((i) => ({ id: i._id.toHexString(), code: i.code, name: i.name, uom: i.baseUom }))}
        />
      </Card>
    </>
  );
}
