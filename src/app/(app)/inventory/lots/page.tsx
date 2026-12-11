import Link from "next/link";
import { col } from "@/db/collections";
import { escapeRegex } from "@/domain/context";
import { Card, fmt, PageHeader, Pill, Table } from "@/components/ui";
import { pageCtx, sp } from "@/lib/page";
import { InventoryTabs } from "../InventoryTabs";

export const metadata = { title: "Batches" };

export default async function Lots({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await pageCtx();
  const params = await searchParams;
  const q = sp(params, "q").trim();
  const qc = sp(params, "qc");
  const view = sp(params, "view");
  const filter: Record<string, unknown> = { siteId: ctx.site._id };
  if (qc) filter.qcStatus = qc;
  if (view === "expiring") Object.assign(filter, { expiryDate: { $lte: new Date(Date.now() + 60 * 86400_000) }, qcStatus: { $in: ["RELEASED", "QUARANTINE", "ON_HOLD"] } });
  if (view === "retest") Object.assign(filter, { retestDate: { $lte: new Date(Date.now() + 30 * 86400_000) }, qcStatus: "RELEASED" });
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    filter.$or = [{ code: rx }, { itemName: rx }, { itemCode: rx }, { supplierBatch: rx }, { poNumber: rx }, { supplierName: rx }];
  }
  const lots = await col(ctx.db)
    .lots.find(filter)
    .sort(view ? { expiryDate: 1 } : { receivedAt: -1 })
    .limit(400)
    .toArray();
  const tz = ctx.site.timezone;
  return (
    <>
      <PageHeader title="Batches" subtitle="Internal AT batches: one per received supplier batch, and one per production batch." />
      <InventoryTabs current="/inventory/lots" />
      <form className="mb-3 flex flex-wrap items-center gap-2">
        <input className="input max-w-xs" name="q" defaultValue={q} placeholder="Batch, supplier batch, item, PO" />
        <button className="btn btn-ghost">Search</button>
        {[
          ["", "", "All"],
          ["QUARANTINE", "", "Quarantine"],
          ["RELEASED", "", "Released"],
          ["ON_HOLD", "", "On hold"],
          ["REJECTED", "", "Rejected"],
          ["EXPIRED", "", "Expired"],
          ["", "expiring", "Expiring in 60 days"],
          ["", "retest", "Retest due"],
        ].map(([s, v, l]) => (
          <Link key={l} className={`pill ${qc === s && view === v ? "pill-info" : "pill-muted"}`} href={`/inventory/lots?${new URLSearchParams({ ...(s && { qc: s }), ...(v && { view: v }) })}`}>
            {l}
          </Link>
        ))}
      </form>
      <Card pad={false}>
        <Table head={["AT batch", "Item", "Origin", "Supplier / batch", "Received", "Qty", "Expiry", "QC"]} empty="No batches match">
          {lots.map((l) => {
            const days = fmt.days(l.expiryDate);
            return (
              <tr key={l._id.toHexString()}>
                <td>
                  <Link className="link mono" href={`/inventory/lots/${l._id}`}>
                    {l.code}
                  </Link>
                </td>
                <td>
                  {l.itemName}
                  <div className="mono text-[11px] text-ink-600">{l.itemCode}</div>
                </td>
                <td>{l.origin === "RECEIPT" ? l.poNumber ?? "Receipt" : "Production"}</td>
                <td>
                  {l.supplierName ?? "-"}
                  <div className="mono text-[11px]">{l.supplierBatch}</div>
                </td>
                <td>{fmt.date(l.receivedAt, tz)}</td>
                <td className="num">{fmt.qty(l.qtyReceived, l.uom)}</td>
                <td className={days !== null && days < 0 ? "font-semibold text-danger" : days !== null && days < 60 ? "font-semibold text-[#8a5800]" : ""}>{fmt.date(l.expiryDate, tz)}</td>
                <td>
                  <Pill value={l.qcStatus} />
                  {l.holdCount > 0 && <Pill value="HOLD" tone="danger" />}
                </td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </>
  );
}
