import { col } from "@/db/collections";
import { SoForm } from "@/components/SoForm";
import { Card, PageHeader } from "@/components/ui";
import { pageCtxWith } from "@/lib/page";

export const metadata = { title: "New sales order" };

export default async function NewSo() {
  const ctx = await pageCtxWith("ship");
  const c = col(ctx.db);
  const [customers, items, avail] = await Promise.all([
    c.customers.find({ active: true }).sort({ name: 1 }).toArray(),
    c.items.find({ active: true, type: "FG" }).sort({ name: 1 }).toArray(),
    c.lpns
      .aggregate<{ _id: string; q: number }>([
        { $match: { siteId: ctx.site._id, itemType: "FG", qcStatus: "RELEASED", holdCount: 0, status: { $in: ["STORED", "RECEIVED"] } } },
        { $group: { _id: "$itemCode", q: { $sum: { $subtract: ["$qty", "$allocatedQty"] } } } },
      ])
      .toArray(),
  ]);
  return (
    <>
      <PageHeader crumbs={[{ href: "/outbound", label: "Outbound" }]} title="New sales order" />
      <Card>
        <SoForm
          customers={customers.map((x) => ({ id: x._id.toHexString(), label: `${x.code} - ${x.name}` }))}
          items={items.map((i) => ({ id: i._id.toHexString(), label: `${i.code} - ${i.name}`, uom: i.baseUom, available: Math.round((avail.find((a) => a._id === i.code)?.q ?? 0) * 1000) / 1000 }))}
        />
      </Card>
    </>
  );
}
