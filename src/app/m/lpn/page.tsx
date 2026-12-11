import Link from "next/link";
import { col } from "@/db/collections";
import { fmt } from "@/components/ui";
import { pageCtx, sp } from "@/lib/page";
import { LookupInput } from "./LookupInput";

export const dynamic = "force-dynamic";

export default async function LpnLookup({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await pageCtx();
  const code = sp(await searchParams, "code").trim().toUpperCase();
  const c = col(ctx.db);
  const lpn = code ? await c.lpns.findOne({ code, siteId: ctx.site._id }) : null;
  const [lot, txns] = lpn ? await Promise.all([c.lots.findOne({ _id: lpn.lotId }), c.txns.find({ lpnId: lpn._id }).sort({ at: -1 }).limit(15).toArray()]) : [null, []];
  const tz = ctx.site.timezone;
  const ok = lpn?.qcStatus === "RELEASED" && lpn.holdCount === 0;
  return (
    <div className="space-y-3">
      <h1 className="font-display text-[20px] font-extrabold text-ink-900">LPN lookup</h1>
      <LookupInput />
      {code && !lpn && <div className="scan-block rounded-xl p-4 font-bold">No LPN {code} at {ctx.site.code}</div>}
      {lpn && (
        <>
          <div className={`rounded-xl p-4 ${ok ? "scan-ok" : lpn.qcStatus === "QUARANTINE" ? "scan-warn" : "scan-block"}`}>
            <div className="mono text-[14px] opacity-80">{lpn.code}</div>
            <div className="font-display text-[22px] font-extrabold">{lpn.qcStatus}{lpn.holdCount ? " + HOLD" : ""}</div>
            <div>{lpn.itemName}</div>
          </div>
          <div className="card space-y-1 p-3 text-[15px]">
            {[
              ["Item", `${lpn.itemCode} ${lpn.itemName}`],
              ["AT batch", lpn.lotCode],
              ["Supplier batch", lot?.supplierBatch ?? "-"],
              ["Qty", `${lpn.qty} ${lpn.uom}${lpn.units ? ` (${lpn.units} × ${lpn.containerCode ?? "units"})` : ""}`],
              ["Allocated", lpn.allocatedQty ? `${lpn.allocatedQty} ${lpn.uom}` : "-"],
              ["Location", lpn.locationCode],
              ["Status", lpn.status],
              ["Expiry", fmt.date(lot?.expiryDate, tz)],
              ["Received", fmt.date(lpn.createdAt, tz)],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 border-b border-ink-100 py-1 last:border-0">
                <span className="text-ink-600">{k}</span>
                <span className="text-right font-semibold">{v}</span>
              </div>
            ))}
          </div>
          <div className="card p-3">
            <div className="caps mb-2">History</div>
            <ul className="space-y-2 text-[13px]">
              {txns.map((t) => (
                <li key={t._id.toHexString()} className="border-b border-ink-100 pb-1 last:border-0">
                  <div className="flex justify-between">
                    <span className="font-bold">{t.type.replace(/_/g, " ")}</span>
                    <span className="text-ink-600">{fmt.dateTime(t.at, tz)}</span>
                  </div>
                  <div className="text-ink-600">
                    {t.qtyDelta ? `${t.qtyDelta > 0 ? "+" : ""}${t.qtyDelta} ${t.uom ?? ""} ` : ""}
                    {t.fromLocationCode && t.toLocationCode && t.fromLocationCode !== t.toLocationCode ? `${t.fromLocationCode} → ${t.toLocationCode} ` : ""}
                    {t.statusTo ? `→ ${t.statusTo} ` : ""}· {t.userName}
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <Link href={`/inventory/lpns/${encodeURIComponent(lpn.code)}`} className="btn btn-ghost w-full justify-center">
            Open on desktop
          </Link>
        </>
      )}
    </div>
  );
}
