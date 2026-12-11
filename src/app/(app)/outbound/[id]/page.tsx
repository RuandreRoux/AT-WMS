import Link from "next/link";
import { notFound } from "next/navigation";
import { ObjectId } from "mongodb";
import { col } from "@/db/collections";
import { DISPATCH_CHECKS } from "@/domain/outbound";
import { Action } from "@/components/forms";
import { Card, fmt, KV, PageHeader, Pill, Table } from "@/components/ui";
import { can } from "@/lib/auth/permissions";
import { pageCtxWith } from "@/lib/page";

export default async function SoPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await pageCtxWith(["ship", "ship.approve"]);
  const { id } = await params;
  if (!ObjectId.isValid(id)) notFound();
  const c = col(ctx.db);
  const so = await c.salesOrders.findOne({ _id: new ObjectId(id), siteId: ctx.site._id });
  if (!so) notFound();
  const [tasks, staged, shipments] = await Promise.all([
    c.tasks.find({ refId: so._id, type: "PICK" }).sort({ createdAt: 1 }).toArray(),
    c.lpns.find({ "reservedFor.refId": so._id, status: "STAGED" }).toArray(),
    c.shipments.find({ salesOrderId: so._id }).toArray(),
  ]);
  const role = ctx.user.role;
  const open = !["SHIPPED", "CANCELLED"].includes(so.status);
  const tz = ctx.site.timezone;
  return (
    <>
      <PageHeader
        crumbs={[{ href: "/outbound", label: "Outbound" }]}
        title={
          <span className="flex items-center gap-2">
            <span className="mono">{so.code}</span> <Pill value={so.status} />
          </span>
        }
        subtitle={`${so.customerName}${so.customerRef ? ` · ref ${so.customerRef}` : ""} · required ${fmt.date(so.requiredDate, tz)}`}
        actions={
          <>
            {open && can(role, "ship") && ["OPEN", "ALLOCATED", "PICKING"].includes(so.status) && (
              <Action label="Allocate (FEFO)" className="btn btn-primary" url={`/api/sales-orders/${so._id}/allocate`} confirm="Allocate released finished goods, first expiry first, and create pick tasks to dispatch?" success="Allocated. Short: {short}" />
            )}
            {open && staged.length > 0 && can(role, "ship.approve") && (
              <Action
                label="Dispatch"
                className="btn btn-primary"
                url={`/api/sales-orders/${so._id}/ship`}
                title="Dispatch quality check"
                wide
                intro={`${staged.length} LPN${staged.length === 1 ? "" : "s"} staged at dispatch. Every check must be ticked. Each pallet passes the QC gate again. Your password is the supervisor's approval.`}
                fields={[
                  ...DISPATCH_CHECKS.map((ch) => ({ name: ch.key, label: ch.label, type: "checkbox" as const })),
                  { name: "carrier", label: "Carrier", type: "text" as const },
                  { name: "vehicleRef", label: "Vehicle / truck", type: "text" as const },
                  { name: "password", label: "Your password (approval)", type: "password" as const, required: true },
                ]}
                submitLabel="Approve and ship"
                redirect="/outbound/shipments/{_id}"
              />
            )}
            {open && can(role, "ship") && <Action label="Cancel" danger url={`/api/sales-orders/${so._id}/cancel`} fields={[{ name: "reason", label: "Reason", type: "textarea", required: true }]} submitLabel="Cancel order" />}
          </>
        }
      />
      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card title="Lines" pad={false}>
            <Table head={["#", "Product", "Ordered", "Allocated", "Picked", "Shipped"]}>
              {so.lines.map((l) => (
                <tr key={l.lineNo}>
                  <td>{l.lineNo}</td>
                  <td>
                    {l.itemName} <span className="mono text-[11px] text-ink-600">{l.itemCode}</span>
                  </td>
                  <td className="num">{fmt.qty(l.qty, l.uom)}</td>
                  <td className="num">{fmt.qty(l.allocatedQty)}</td>
                  <td className="num">{fmt.qty(l.pickedQty)}</td>
                  <td className="num">{fmt.qty(l.shippedQty)}</td>
                </tr>
              ))}
            </Table>
          </Card>
          <Card title="Pick tasks" pad={false}>
            <Table head={["Task", "LPN", "Batch", "Qty", "From", "Status"]} empty="Not allocated yet">
              {tasks.map((t) => (
                <tr key={t._id.toHexString()}>
                  <td className="mono">{t.code}</td>
                  <td className="mono">{t.lpnCode}</td>
                  <td className="mono">{t.lotCode}</td>
                  <td className="num">{fmt.qty(t.qty, t.uom)}</td>
                  <td className="mono">{t.fromLocationCode}</td>
                  <td>
                    <Pill value={t.status} />
                  </td>
                </tr>
              ))}
            </Table>
          </Card>
          <Card title="Staged for dispatch" pad={false}>
            <Table head={["LPN", "Product", "Batch", "Qty", "Location", "QC"]} empty="Nothing picked yet">
              {staged.map((l) => (
                <tr key={l._id.toHexString()}>
                  <td>
                    <Link className="link mono" href={`/inventory/lpns/${l.code}`}>
                      {l.code}
                    </Link>
                  </td>
                  <td>{l.itemName}</td>
                  <td className="mono">{l.lotCode}</td>
                  <td className="num">{fmt.qty(l.qty, l.uom)}</td>
                  <td className="mono">{l.locationCode}</td>
                  <td>
                    <Pill value={l.qcStatus} />
                  </td>
                </tr>
              ))}
            </Table>
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="Order">
            <KV
              items={[
                ["Customer", so.customerName],
                ["Reference", so.customerRef],
                ["Required", fmt.date(so.requiredDate, tz)],
                ["Created", `${so.createdBy.name}, ${fmt.dateTime(so.createdAt, tz)}`],
                ["Shipments", shipments.length ? shipments.map((s) => <Link key={s.code} className="link mono mr-2" href={`/outbound/shipments/${s._id}`}>{s.code}</Link>) : null],
              ]}
            />
          </Card>
          <Card title="Dispatch checks (deck slide 9)">
            <ul className="list-disc space-y-1 pl-5 text-[13px]">
              {DISPATCH_CHECKS.map((ch) => (
                <li key={ch.key}>{ch.label}</li>
              ))}
              <li>Supervisor approval (password)</li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
