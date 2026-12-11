import Link from "next/link";
import { col } from "@/db/collections";
import { Card, fmt, PageHeader, Table } from "@/components/ui";
import { pageCtxWith } from "@/lib/page";

export const metadata = { title: "Shipments" };

export default async function Shipments() {
  const ctx = await pageCtxWith(["ship", "ship.approve", "trace.view"]);
  const rows = await col(ctx.db).shipments.find({ siteId: ctx.site._id }).sort({ shippedAt: -1 }).limit(200).toArray();
  return (
    <>
      <PageHeader crumbs={[{ href: "/outbound", label: "Outbound" }]} title="Shipments" subtitle="What left the site, to whom, which batches, and who approved it." />
      <Card pad={false}>
        <Table head={["Shipment", "Order", "Customer", "Shipped", "LPNs", "Batches", "Approved by"]} empty="Nothing shipped yet">
          {rows.map((s) => (
            <tr key={s._id.toHexString()}>
              <td>
                <Link className="link mono" href={`/outbound/shipments/${s._id}`}>
                  {s.code}
                </Link>
              </td>
              <td>
                <Link className="link mono" href={`/outbound/${s.salesOrderId}`}>
                  {s.salesOrderCode}
                </Link>
              </td>
              <td>{s.customerName}</td>
              <td>{fmt.dateTime(s.shippedAt, ctx.site.timezone)}</td>
              <td className="num">{s.lpns.length}</td>
              <td className="mono text-[12px]">{[...new Set(s.lpns.map((l) => l.lotCode))].join(", ")}</td>
              <td>{s.approvedBy.name}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
