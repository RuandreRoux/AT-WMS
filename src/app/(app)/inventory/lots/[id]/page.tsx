import Link from "next/link";
import { notFound } from "next/navigation";
import { ObjectId } from "mongodb";
import { Printer } from "lucide-react";
import { col } from "@/db/collections";
import { Action } from "@/components/forms";
import { Card, fmt, KV, PageHeader, Pill, Table } from "@/components/ui";
import { can } from "@/lib/auth/permissions";
import { pageCtx } from "@/lib/page";

export default async function LotPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await pageCtx();
  const { id } = await params;
  if (!ObjectId.isValid(id)) notFound();
  const c = col(ctx.db);
  const lot = await c.lots.findOne({ _id: new ObjectId(id), siteId: ctx.site._id });
  if (!lot) notFound();
  const [lpns, inspections, samples, holds, attachments, holdReasons] = await Promise.all([
    c.lpns.find({ lotId: lot._id }).sort({ code: 1 }).toArray(),
    c.inspections.find({ lotId: lot._id }).sort({ createdAt: -1 }).toArray(),
    c.samples.find({ lotId: lot._id }).toArray(),
    c.holds.find({ targetType: "LOT", targetId: lot._id }).sort({ createdAt: -1 }).toArray(),
    c.attachments.find({ entityType: "LOT", entityId: lot._id }).toArray(),
    c.reasonCodes.find({ category: "HOLD", active: true }).toArray(),
  ]);
  const role = ctx.user.role;
  const tz = ctx.site.timezone;
  const onHand = lpns.filter((l) => ["RECEIVED", "STORED", "STAGED"].includes(l.status));
  const d = (x?: Date | null) => (x ? x.toISOString().slice(0, 10) : "");
  return (
    <>
      <PageHeader
        crumbs={[{ href: "/inventory/lots", label: "Batches" }]}
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span className="mono">{lot.code}</span> <Pill value={lot.qcStatus} /> {lot.holdCount > 0 && <Pill value={`${lot.holdCount} HOLD`} tone="danger" />}
          </span>
        }
        subtitle={`${lot.itemName} (${lot.itemCode})`}
        actions={
          <>
            <Link className="btn btn-ghost" href={`/trace?lot=${lot._id}&dir=backward`}>
              Trace back
            </Link>
            <Link className="btn btn-ghost" href={`/trace?lot=${lot._id}&dir=forward`}>
              Trace forward
            </Link>
            <a className="btn btn-ghost" href={`/print/labels?lot=${lot._id}`} target="_blank" rel="noreferrer">
              <Printer size={15} /> Labels
            </a>
            {can(role, "hold.manage") && (
              <Action
                label="Hold batch"
                danger
                url="/api/holds"
                body={{ targetType: "LOT", code: lot.code }}
                fields={[
                  { name: "reasonCode", label: "Reason", type: "select", required: true, options: holdReasons.map((r) => ({ value: r.code, label: r.description })) },
                  { name: "note", label: "Note", type: "text" },
                ]}
                submitLabel="Place hold"
              />
            )}
            {can(role, "qc.release") && lot.qcStatus !== "QUARANTINE" && (
              <Action
                label="Change QC status"
                url={`/api/lots/${lot._id}/status`}
                title={`Change QC status of ${lot.code}`}
                intro="Every LPN of the batch follows. Releasing needs a passing inspection on record, or a QC manager's concession. Your password is the signature."
                fields={[
                  { name: "status", label: "New status", type: "select", required: true, options: ["RELEASED", "ON_HOLD", "REJECTED"].filter((s) => s !== lot.qcStatus).map((s) => ({ value: s, label: s.replace("_", " ") })) },
                  { name: "reason", label: "Reason", type: "textarea", required: true },
                  { name: "retestDate", label: "New retest date (optional)", type: "date", defaultValue: d(lot.retestDate) },
                  { name: "expiryDate", label: "New expiry date (optional)", type: "date", defaultValue: d(lot.expiryDate) },
                  { name: "password", label: "Your password (signature)", type: "password", required: true },
                ]}
                submitLabel="Sign and change"
              />
            )}
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Batch">
          <KV
            items={[
              ["Origin", lot.origin === "RECEIPT" ? "Received" : "Produced"],
              ["Supplier", lot.supplierName],
              ["Supplier batch", <span key="s" className="mono">{lot.supplierBatch}</span>],
              ["PO", lot.poId ? <Link key="po" className="link mono" href={`/orders/${lot.poId}`}>{lot.poNumber}</Link> : null],
              ["GRN", lot.receiptId ? <Link key="r" className="link" href={`/receiving/${lot.receiptId}`}>view</Link> : null],
              ["Production order", lot.productionOrderId ? <Link key="mo" className="link" href={`/production/${lot.productionOrderId}`}>view</Link> : null],
              ["Received / made", fmt.dateTime(lot.receivedAt, tz)],
              ["Quantity", fmt.qty(lot.qtyReceived, lot.uom)],
              ["On hand", `${fmt.qty(Math.round(onHand.reduce((a, l) => a + l.qty, 0) * 1000) / 1000, lot.uom)} in ${onHand.length} LPNs`],
              ["Manufactured", fmt.date(lot.mfgDate, tz)],
              ["Expiry", fmt.date(lot.expiryDate, tz)],
              ["Retest", lot.retestDate ? fmt.date(lot.retestDate, tz) : null],
              ["COA received", lot.coaReceived ? "Yes" : "No"],
            ]}
          />
          {attachments.length > 0 && (
            <ul className="mt-3 space-y-1 text-[13px]">
              {attachments.map((a) => (
                <li key={a._id.toHexString()}>
                  <a className="link" href={a.url} target="_blank" rel="noreferrer">
                    {a.kind}: {a.fileName}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <div className="space-y-4 lg:col-span-2">
          <Card title="QC status history" pad={false}>
            <Table head={["When", "Status", "By", "Note"]}>
              {[...lot.statusHistory].reverse().map((h, i) => (
                <tr key={i}>
                  <td className="whitespace-nowrap">{fmt.dateTime(h.at, tz)}</td>
                  <td>
                    <Pill value={h.status} />
                  </td>
                  <td>{h.by}</td>
                  <td className="text-[12px]">{h.note}</td>
                </tr>
              ))}
            </Table>
          </Card>
          <Card title="Inspections and samples" pad={false}>
            <Table head={["Record", "Type", "Status", "Outcome / decision", "When"]} empty="None">
              {inspections.map((i) => (
                <tr key={i._id.toHexString()}>
                  <td>
                    <Link className="link mono" href={`/quality/inspections/${i._id}`}>
                      {i.code}
                    </Link>
                  </td>
                  <td>{i.type}</td>
                  <td>
                    <Pill value={i.status} />
                  </td>
                  <td>
                    <Pill value={i.outcome} /> {i.decision && <Pill value={i.decision} />}
                  </td>
                  <td>{fmt.dateTime(i.updatedAt, tz)}</td>
                </tr>
              ))}
              {samples.map((s) => (
                <tr key={s._id.toHexString()}>
                  <td className="mono">{s.code}</td>
                  <td>SAMPLE {s.type}</td>
                  <td>{s.disposedAt ? "Disposed" : `Kept at ${s.locationCode ?? "-"}`}</td>
                  <td>
                    {s.amount} {s.unit}
                  </td>
                  <td>{fmt.dateTime(s.createdAt, tz)}</td>
                </tr>
              ))}
            </Table>
          </Card>
          {holds.length > 0 && (
            <Card title="Holds" pad={false}>
              <Table head={["Reason", "Placed", "Status", "Released"]}>
                {holds.map((h) => (
                  <tr key={h._id.toHexString()}>
                    <td>
                      {h.reasonCode} <span className="text-[12px] text-ink-600">{h.note}</span>
                    </td>
                    <td>
                      {h.placedBy.name}, {fmt.dateTime(h.createdAt, tz)}
                    </td>
                    <td>
                      <Pill value={h.status} tone={h.status === "ACTIVE" ? "danger" : "muted"} />
                    </td>
                    <td className="text-[12px]">{h.releasedBy ? `${h.releasedBy.name}: ${h.releaseNote}` : ""}</td>
                  </tr>
                ))}
              </Table>
            </Card>
          )}
          <Card title={`LPNs (${lpns.length})`} pad={false}>
            <Table head={["LPN", "Qty", "Location", "Status", "QC"]}>
              {lpns.map((l) => (
                <tr key={l._id.toHexString()}>
                  <td>
                    <Link className="link mono" href={`/inventory/lpns/${l.code}`}>
                      {l.code}
                    </Link>
                  </td>
                  <td className="num">{fmt.qty(l.qty, l.uom)}</td>
                  <td className="mono">{l.locationCode}</td>
                  <td>
                    <Pill value={l.status} />
                  </td>
                  <td>
                    <Pill value={l.qcStatus} />
                  </td>
                </tr>
              ))}
            </Table>
          </Card>
        </div>
      </div>
    </>
  );
}
