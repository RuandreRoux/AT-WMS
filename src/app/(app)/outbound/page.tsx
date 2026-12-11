import Link from "next/link";
import { col } from "@/db/collections";
import { Card, fmt, PageHeader, Pill, Table, Tabs } from "@/components/ui";
import { can } from "@/lib/auth/permissions";
import { pageCtxWith, sp } from "@/lib/page";

export const metadata = { title: "Outbound" };

export default async function Outbound({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await pageCtxWith(["ship", "ship.approve"]);
  const tab = sp(await searchParams, "tab") || "open";
  const c = col(ctx.db);
  const status = tab === "shipped" ? ["SHIPPED"] : tab === "cancelled" ? ["CANCELLED"] : ["OPEN", "ALLOCATED", "PICKING", "PICKED"];
  const orders = await c.salesOrders.find({ siteId: ctx.site._id, status: { $in: status as never[] } }).sort(tab === "open" ? { requiredDate: 1 } : { updatedAt: -1 }).limit(200).toArray();
  const tz = ctx.site.timezone;
  return (
    <>
      <PageHeader
        title="Outbound"
        subtitle="Sales orders for finished goods. Only released finished goods are allocated (FEFO), and every pallet passes the QC gate again at dispatch."
        actions={
          <>
            <Link className="btn btn-ghost" href="/outbound/shipments">
              Shipments
            </Link>
            {can(ctx.user.role, "ship") && (
              <Link className="btn btn-primary" href="/outbound/new">
                New sales order
              </Link>
            )}
          </>
        }
      />
      <Tabs
        current={`/outbound?tab=${tab}`}
        tabs={[
          { href: "/outbound?tab=open", label: "Open" },
          { href: "/outbound?tab=shipped", label: "Shipped" },
          { href: "/outbound?tab=cancelled", label: "Cancelled" },
        ]}
      />
      <Card pad={false}>
        <Table head={["Order", "Customer", "Ref", "Required", "Lines", "Allocated", "Picked", "Status"]} empty="No orders">
          {orders.map((o) => {
            const q = o.lines.reduce((a, l) => a + l.qty, 0);
            const al = o.lines.reduce((a, l) => a + l.allocatedQty, 0);
            const pk = o.lines.reduce((a, l) => a + l.pickedQty, 0);
            const late = o.requiredDate && o.requiredDate < new Date() && o.status !== "SHIPPED";
            return (
              <tr key={o._id.toHexString()}>
                <td>
                  <Link className="link mono" href={`/outbound/${o._id}`}>
                    {o.code}
                  </Link>
                </td>
                <td>{o.customerName}</td>
                <td>{o.customerRef}</td>
                <td className={late ? "font-semibold text-danger" : ""}>{fmt.date(o.requiredDate, tz)}</td>
                <td className="text-[12px]">{o.lines.map((l) => `${l.qty} × ${l.itemName}`).join("; ")}</td>
                <td className="num">{q ? Math.round((al / q) * 100) : 0}%</td>
                <td className="num">{q ? Math.round((pk / q) * 100) : 0}%</td>
                <td>
                  <Pill value={o.status} />
                </td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </>
  );
}
