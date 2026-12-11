import { notFound } from "next/navigation";
import { ObjectId } from "mongodb";
import { col } from "@/db/collections";
import { fmt } from "@/components/ui";
import { PrintButton } from "@/components/PrintButton";
import { pageCtx } from "@/lib/page";

export default async function PrintDelivery({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await pageCtx();
  const { id } = await params;
  if (!ObjectId.isValid(id)) notFound();
  const c = col(ctx.db);
  const s = await c.shipments.findOne({ _id: new ObjectId(id), siteId: ctx.site._id });
  if (!s) notFound();
  const so = await c.salesOrders.findOne({ _id: s.salesOrderId });
  const items = await c.items.find({ _id: { $in: s.lpns.map((l) => l.itemId) } }).toArray();
  const tz = ctx.site.timezone;
  return (
    <div className="doc-page">
      <div className="no-print mb-4">
        <PrintButton />
      </div>
      <h1>Delivery note {s.code}</h1>
      <p>
        {ctx.site.name} · {fmt.dateTime(s.shippedAt, tz)}
      </p>
      <table>
        <tbody>
          <tr>
            <th>Customer</th>
            <td>{s.customerName}</td>
            <th>Order</th>
            <td>
              {s.salesOrderCode} {so?.customerRef ? `(ref ${so.customerRef})` : ""}
            </td>
          </tr>
          <tr>
            <th>Carrier</th>
            <td>{s.carrier}</td>
            <th>Vehicle</th>
            <td>{s.vehicleRef}</td>
          </tr>
        </tbody>
      </table>
      <table>
        <thead>
          <tr>
            <th>Product</th>
            <th>Batch</th>
            <th>LPN</th>
            <th>Quantity</th>
            <th>Dangerous goods</th>
          </tr>
        </thead>
        <tbody>
          {s.lpns.map((l) => {
            const it = items.find((x) => x._id.equals(l.itemId));
            return (
              <tr key={l.lpnCode}>
                <td>
                  {it?.name ?? l.itemCode} ({l.itemCode})
                </td>
                <td>{l.lotCode}</td>
                <td>{l.lpnCode}</td>
                <td>
                  {l.qty} {l.uom}
                  {it?.packSize ? ` × ${it.packSize} L` : ""}
                </td>
                <td>{it && (it.dgClass || it.unNumber) ? `Class ${it.dgClass ?? "-"} UN ${it.unNumber ?? "-"} PG ${it.packingGroup ?? "-"}` : "-"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <table>
        <tbody>
          <tr>
            <th>Dispatch approved by</th>
            <td>
              {s.approvedBy.name}, {fmt.dateTime(s.approvedBy.at, tz)}
            </td>
            <th>Received by (name, signature, date)</th>
            <td style={{ height: "18mm" }} />
          </tr>
        </tbody>
      </table>
    </div>
  );
}
