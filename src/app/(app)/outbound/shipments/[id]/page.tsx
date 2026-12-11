import Link from "next/link";
import { notFound } from "next/navigation";
import { ObjectId } from "mongodb";
import { Printer } from "lucide-react";
import { col } from "@/db/collections";
import { DISPATCH_CHECKS } from "@/domain/outbound";
import { AttachmentUpload } from "@/components/AttachmentUpload";
import { Card, fmt, KV, PageHeader, Pill, Table } from "@/components/ui";
import { can } from "@/lib/auth/permissions";
import { pageCtxWith } from "@/lib/page";

export default async function ShipmentPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await pageCtxWith(["ship", "ship.approve", "trace.view"]);
  const { id } = await params;
  if (!ObjectId.isValid(id)) notFound();
  const c = col(ctx.db);
  const s = await c.shipments.findOne({ _id: new ObjectId(id), siteId: ctx.site._id });
  if (!s) notFound();
  const attachments = await c.attachments.find({ entityType: "SHIPMENT", entityId: s._id }).toArray();
  const tz = ctx.site.timezone;
  return (
    <>
      <PageHeader
        crumbs={[{ href: "/outbound/shipments", label: "Shipments" }]}
        title={<span className="mono">{s.code}</span>}
        subtitle={`${s.customerName} · ${fmt.dateTime(s.shippedAt, tz)}`}
        actions={
          <a className="btn btn-ghost" href={`/print/delivery/${s._id}`} target="_blank" rel="noreferrer">
            <Printer size={15} /> Delivery note
          </a>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Shipment">
          <KV
            items={[
              ["Sales order", <Link key="so" className="link mono" href={`/outbound/${s.salesOrderId}`}>{s.salesOrderCode}</Link>],
              ["Customer", s.customerName],
              ["Carrier", s.carrier],
              ["Vehicle", s.vehicleRef],
              ["Approved by", `${s.approvedBy.name}, ${fmt.dateTime(s.approvedBy.at, tz)} (password)`],
              ["Shipped by", s.shippedBy.name],
            ]}
          />
          <h4 className="caps mb-1 mt-4">Dispatch checklist</h4>
          <ul className="space-y-1 text-[13px]">
            {DISPATCH_CHECKS.map((ch) => (
              <li key={ch.key}>
                <Pill value={s.checklist[ch.key] ? "YES" : "NO"} tone={s.checklist[ch.key] ? "ok" : "danger"} /> {ch.label}
              </li>
            ))}
          </ul>
          <h4 className="caps mb-1 mt-4">Photos and documents</h4>
          <ul className="mb-2 space-y-1 text-[13px]">
            {attachments.map((a) => (
              <li key={a._id.toHexString()}>
                <a className="link" href={a.url} target="_blank" rel="noreferrer">
                  {a.kind}: {a.fileName}
                </a>
              </li>
            ))}
          </ul>
          {can(ctx.user.role, "ship") && <AttachmentUpload entityType="SHIPMENT" entityId={s._id.toHexString()} kinds={["PHOTO", "DOCUMENT"]} />}
        </Card>
        <Card title="LPNs shipped" className="lg:col-span-2" pad={false}>
          <Table head={["LPN", "Product", "Batch", "Qty", ""]}>
            {s.lpns.map((l) => (
              <tr key={l.lpnCode}>
                <td>
                  <Link className="link mono" href={`/inventory/lpns/${l.lpnCode}`}>
                    {l.lpnCode}
                  </Link>
                </td>
                <td className="mono">{l.itemCode}</td>
                <td>
                  <Link className="link mono" href={`/inventory/lots/${l.lotId}`}>
                    {l.lotCode}
                  </Link>
                </td>
                <td className="num">{fmt.qty(l.qty, l.uom)}</td>
                <td>
                  <Link className="btn btn-sm btn-ghost" href={`/trace?lot=${l.lotId}&dir=backward`}>
                    Trace
                  </Link>
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
    </>
  );
}
