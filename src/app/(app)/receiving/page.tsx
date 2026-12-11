import Link from "next/link";
import { ObjectId } from "mongodb";
import { col } from "@/db/collections";
import { OPEN_PO_STATUSES } from "@/domain/purchase-orders";
import { ReceiveForm } from "@/components/ReceiveForm";
import { Card, fmt, PageHeader, Pill, Table } from "@/components/ui";
import { pageCtxWith, sp } from "@/lib/page";

export const metadata = { title: "Receiving" };

export default async function Receiving({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await pageCtxWith("receive");
  const params = await searchParams;
  const poId = sp(params, "po");
  const unplanned = sp(params, "unplanned") === "1";
  const c = col(ctx.db);
  const [docks, containers] = await Promise.all([
    c.locations.find({ siteId: ctx.site._id, type: "RECEIVING", active: true }).sort({ sequence: 1 }).toArray(),
    c.containerTypes.find({ active: true }).sort({ code: 1 }).toArray(),
  ]);
  const dockOpts = docks.map((d) => ({ id: d._id.toHexString(), label: `${d.code} ${d.name}` }));
  const ctOpts = containers.map((x) => ({ id: x._id.toHexString(), label: x.name, capacity: x.capacity, uom: x.uom }));

  if (poId && ObjectId.isValid(poId)) {
    const po = await c.purchaseOrders.findOne({ _id: new ObjectId(poId), siteId: ctx.site._id });
    if (po) {
      const supplier = await c.suppliers.findOne({ _id: po.supplierId });
      return (
        <>
          <PageHeader
            crumbs={[{ href: "/receiving", label: "Receiving" }]}
            title={
              <span>
                Receive <span className="mono">{po.poNumber}</span>
              </span>
            }
            subtitle={
              <>
                {po.supplierName} · ETA {fmt.date(po.eta)} · <Pill value={po.status} /> {supplier && supplier.status !== "APPROVED" && <Pill value={`supplier ${supplier.status}`} tone={supplier.status === "BLOCKED" ? "danger" : "warn"} />}
              </>
            }
          />
          <Card>
            <ReceiveForm
              poId={po._id.toHexString()}
              poNumber={po.poNumber}
              supplierName={po.supplierName}
              poLines={po.lines.map((l) => ({ lineNo: l.lineNo, itemCode: l.itemCode, itemName: l.itemName, uom: l.uom, ordered: l.qtyOrdered, outstanding: Math.max(0, l.qtyOrdered - l.qtyReceived) }))}
              docks={dockOpts}
              containers={ctOpts}
            />
          </Card>
        </>
      );
    }
  }

  if (unplanned) {
    const [suppliers, items, reasons] = await Promise.all([
      c.suppliers.find({ active: true, status: { $in: ["APPROVED", "CONDITIONAL"] } }).sort({ name: 1 }).toArray(),
      c.items.find({ active: true, type: { $in: ["RAW", "PACKAGING", "FG"] } }).sort({ code: 1 }).toArray(),
      c.reasonCodes.find({ category: "UNPLANNED_RECEIPT", active: true }).toArray(),
    ]);
    return (
      <>
        <PageHeader crumbs={[{ href: "/receiving", label: "Receiving" }]} title="Receive without a PO" subtitle="For samples, returns, or deliveries whose PO is not yet raised. A reason is required." />
        <Card>
          <ReceiveForm
            suppliers={suppliers.map((s) => ({ id: s._id.toHexString(), label: `${s.code} - ${s.name}` }))}
            items={items.map((i) => ({ id: i._id.toHexString(), label: `${i.code} - ${i.name}`, uom: i.baseUom }))}
            reasons={reasons.map((r) => ({ id: r.code, label: r.description }))}
            docks={dockOpts}
            containers={ctOpts}
          />
        </Card>
      </>
    );
  }

  const today = new Date(new Date().setHours(0, 0, 0, 0));
  const [expected, receipts] = await Promise.all([
    c.purchaseOrders.find({ siteId: ctx.site._id, status: { $in: OPEN_PO_STATUSES } }).sort({ eta: 1 }).limit(100).toArray(),
    c.receipts.find({ siteId: ctx.site._id }).sort({ createdAt: -1 }).limit(25).toArray(),
  ]);
  return (
    <>
      <PageHeader
        title="Receiving"
        subtitle="Receive against an open PO: each line becomes an internal AT batch, each pallet or container an LPN, all in QUARANTINE."
        actions={
          <Link className="btn btn-ghost" href="/receiving?unplanned=1">
            Receive without PO
          </Link>
        }
      />
      <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
        <Card title="Expected deliveries" pad={false}>
          <Table head={["PO", "Supplier", "Items", "ETA", "Status", ""]} empty="No open purchase orders">
            {expected.map((p) => (
              <tr key={p._id.toHexString()}>
                <td>
                  <Link className="link mono" href={`/orders/${p._id}`}>
                    {p.poNumber}
                  </Link>
                </td>
                <td>{p.supplierName}</td>
                <td className="text-[12px]">{p.lines.filter((l) => l.qtyReceived < l.qtyOrdered).map((l) => l.itemName).join(", ")}</td>
                <td className={p.eta && p.eta < today ? "font-semibold text-danger" : ""}>{fmt.date(p.eta)}</td>
                <td>
                  <Pill value={p.status} />
                </td>
                <td>
                  <Link className="btn btn-primary btn-sm" href={`/receiving?po=${p._id}`}>
                    Receive
                  </Link>
                </td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card title="Recent goods receipts" pad={false}>
          <Table head={["GRN", "PO", "Supplier", "When", "Lines"]} empty="No receipts yet">
            {receipts.map((r) => (
              <tr key={r._id.toHexString()}>
                <td>
                  <Link className="link mono" href={`/receiving/${r._id}`}>
                    {r.code}
                  </Link>
                </td>
                <td className="mono">{r.poNumber ?? "-"}</td>
                <td>{r.supplierName}</td>
                <td>{fmt.dateTime(r.createdAt, ctx.site.timezone)}</td>
                <td className="num">{r.lines.length}</td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
    </>
  );
}
