import Link from "next/link";
import { notFound } from "next/navigation";
import { ObjectId } from "mongodb";
import { col } from "@/db/collections";
import { MILESTONES, OPEN_PO_STATUSES } from "@/domain/purchase-orders";
import { Action } from "@/components/forms";
import { Card, fmt, KV, PageHeader, Pill, Table } from "@/components/ui";
import { can } from "@/lib/auth/permissions";
import { pageCtxWith } from "@/lib/page";

export default async function PoDetail({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await pageCtxWith("po.view");
  const { id } = await params;
  if (!ObjectId.isValid(id)) notFound();
  const c = col(ctx.db);
  const po = await c.purchaseOrders.findOne({ _id: new ObjectId(id), siteId: ctx.site._id });
  if (!po) notFound();
  const [supplier, receipts, lots, shipment] = await Promise.all([
    c.suppliers.findOne({ _id: po.supplierId }),
    c.receipts.find({ poId: po._id }).sort({ createdAt: -1 }).toArray(),
    c.lots.find({ poId: po._id }).sort({ receivedAt: -1 }).toArray(),
    po.shipmentId ? c.inboundShipments.findOne({ _id: po.shipmentId }) : null,
  ]);
  const open = OPEN_PO_STATUSES.includes(po.status);
  const manage = can(ctx.user.role, "po.manage");
  const tz = ctx.site.timezone;
  const d = (x?: Date | null) => (x ? new Date(x).toISOString().slice(0, 10) : "");

  return (
    <>
      <PageHeader
        crumbs={[{ href: "/orders", label: "Open orders" }]}
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span className="mono">{po.poNumber}</span> <Pill value={po.status} />
          </span>
        }
        subtitle={
          <>
            {po.supplierName} {supplier && supplier.status !== "APPROVED" && <Pill value={supplier.status} />}
          </>
        }
        actions={
          <>
            {open && can(ctx.user.role, "receive") && (
              <Link className="btn btn-primary" href={`/receiving?po=${po._id}`}>
                Receive
              </Link>
            )}
            {manage && open && (
              <Action
                label="Add milestone"
                url={`/api/pos/${po._id}/milestones`}
                submitLabel="Add"
                fields={[
                  { name: "type", label: "Milestone", type: "select", required: true, options: Object.keys(MILESTONES).map((m) => ({ value: m, label: m.replace(/_/g, " ") })) },
                  { name: "at", label: "Date", type: "date", defaultValue: new Date().toISOString().slice(0, 10) },
                  { name: "eta", label: "New ETA (optional)", type: "date" },
                  { name: "note", label: "Note", type: "text", placeholder: "Vessel, booking, customs ref..." },
                ]}
              />
            )}
            {manage && open && (
              <Action
                label="Edit"
                method="PATCH"
                url={`/api/pos/${po._id}`}
                submitLabel="Save"
                fields={[
                  { name: "eta", label: "ETA", type: "date", defaultValue: d(po.eta) },
                  { name: "etd", label: "ETD", type: "date", defaultValue: d(po.etd) },
                  { name: "shippingMode", label: "Mode", type: "select", options: ["SEA", "AIR", "ROAD", "RAIL"].map((m) => ({ value: m, label: m })), defaultValue: po.shippingMode ?? "" },
                  { name: "incoterms", label: "Incoterms", type: "text", defaultValue: po.incoterms ?? "" },
                  { name: "originCountry", label: "Origin country", type: "text", defaultValue: po.originCountry ?? "" },
                  { name: "reference", label: "Reference", type: "text", defaultValue: po.reference ?? "" },
                  { name: "notes", label: "Notes", type: "textarea", defaultValue: po.notes ?? "" },
                ]}
              />
            )}
            {manage && open && (
              <Action
                label="Close / cancel"
                url={`/api/pos/${po._id}/close`}
                danger
                submitLabel="Confirm"
                intro="Close a PO when the rest will not come (short-shipped). Cancel it if nothing will be delivered."
                fields={[
                  { name: "mode", label: "Action", type: "select", required: true, options: [{ value: "CLOSE", label: "Close (short-shipped)" }, { value: "CANCEL", label: "Cancel" }] },
                  { name: "note", label: "Reason", type: "text", required: true },
                ]}
              />
            )}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Order" className="lg:col-span-1">
          <KV
            items={[
              ["Supplier", <span key="s">{po.supplierName} <span className="mono text-ink-600">{po.supplierCode}</span></span>],
              ["Origin", po.originCountry],
              ["Mode", po.shippingMode],
              ["Incoterms", po.incoterms],
              ["Ordered", fmt.date(po.orderDate, tz)],
              ["ETD", fmt.date(po.etd, tz)],
              ["ETA", fmt.date(po.eta, tz)],
              ["Shipment", shipment ? <Link key="sh" className="link mono" href={`/orders/shipments#${shipment.code}`}>{shipment.code}</Link> : null],
              ["Reference", po.reference],
              ["Source", po.source],
              ["Created", `${po.createdBy.name}, ${fmt.date(po.createdAt, tz)}`],
              ["Notes", po.notes],
            ]}
          />
        </Card>
        <Card title="Lines" className="lg:col-span-2" pad={false}>
          <Table head={["#", "Item", "Ordered", "Received", "Rejected", "Outstanding", "Status"]}>
            {po.lines.map((l) => (
              <tr key={l.lineNo}>
                <td>{l.lineNo}</td>
                <td>
                  <div className="font-semibold">{l.itemName}</div>
                  <div className="mono text-[11px] text-ink-600">{l.itemCode}</div>
                </td>
                <td className="num">{fmt.qty(l.qtyOrdered, l.uom)}</td>
                <td className="num">{fmt.qty(l.qtyReceived, l.uom)}</td>
                <td className={`num ${l.qtyRejected ? "text-danger" : ""}`}>{fmt.qty(l.qtyRejected, l.uom)}</td>
                <td className="num font-semibold">{fmt.qty(Math.max(0, l.qtyOrdered - l.qtyReceived), l.uom)}</td>
                <td>
                  <Pill value={l.status} />
                </td>
              </tr>
            ))}
          </Table>
        </Card>

        <Card title="Milestones">
          <ol className="relative ml-2 border-l-2 border-ink-100">
            {[...po.milestones].reverse().map((m, i) => (
              <li key={i} className="mb-3 ml-4">
                <span className="absolute -left-[7px] mt-1.5 h-3 w-3 rounded-full border-2 border-white bg-brand" />
                <div className="text-[13px] font-semibold text-ink-900">{m.type.replace(/_/g, " ")}</div>
                <div className="text-[12px] text-ink-600">
                  {fmt.dateTime(m.at, tz)} · {m.by}
                </div>
                {m.note && <div className="text-[12px] text-ink-800">{m.note}</div>}
              </li>
            ))}
          </ol>
        </Card>

        <Card title="Received batches" className="lg:col-span-2" pad={false}>
          <Table head={["GRN", "Batch", "Supplier batch", "Item", "Qty", "Received", "QC"]} empty="Nothing received yet">
            {lots.map((l) => {
              const r = receipts.find((x) => l.receiptId && x._id.equals(l.receiptId));
              return (
                <tr key={l._id.toHexString()}>
                  <td>{r ? <Link className="link mono" href={`/receiving/${r._id}`}>{r.code}</Link> : "-"}</td>
                  <td>
                    <Link className="link mono" href={`/inventory/lots/${l._id}`}>
                      {l.code}
                    </Link>
                  </td>
                  <td className="mono">{l.supplierBatch}</td>
                  <td>{l.itemName}</td>
                  <td className="num">{fmt.qty(l.qtyReceived, l.uom)}</td>
                  <td>{fmt.date(l.receivedAt, tz)}</td>
                  <td>
                    <Pill value={l.qcStatus} />
                  </td>
                </tr>
              );
            })}
          </Table>
        </Card>
      </div>
    </>
  );
}
