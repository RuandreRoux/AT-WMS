import Link from "next/link";
import { ObjectId } from "mongodb";
import { ArrowDownRight, ArrowUpLeft } from "lucide-react";
import { trace, traceSearch, type TraceEdge, type TraceLot, type TraceResult } from "@/domain/trace";
import { Card, fmt, Empty, PageHeader, Pill, Stat, Table } from "@/components/ui";
import { pageCtxWith, sp } from "@/lib/page";
import { PrintButton } from "@/components/PrintButton";

export const metadata = { title: "Traceability" };

function LotBox({ lot, tz }: { lot: TraceLot; tz: string }) {
  return (
    <div className="inline-block min-w-72 rounded-lg border border-ink-200 bg-white p-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Link className="link mono font-bold" href={`/inventory/lots/${lot.id}`}>
          {lot.code}
        </Link>
        <Pill value={lot.itemType} tone="muted" />
        <Pill value={lot.qcStatus} />
      </div>
      <div className="text-[13px] font-semibold">{lot.itemName}</div>
      <div className="text-[12px] text-ink-600">
        {lot.origin === "RECEIPT" ? (
          <>
            {lot.supplierName} · supplier batch <span className="mono">{lot.supplierBatch}</span> · PO <span className="mono">{lot.poNumber ?? "-"}</span> · received {fmt.date(lot.receivedAt, tz)}
          </>
        ) : (
          <>
            Made on {lot.productionOrder ?? "-"} · {fmt.date(lot.receivedAt, tz)}
          </>
        )}
      </div>
      <div className="text-[12px] text-ink-600">
        {fmt.qty(lot.qty, lot.uom)} total · {fmt.qty(lot.onHand, lot.uom)} on hand {lot.expiryDate && `· exp ${fmt.date(lot.expiryDate, tz)}`}
      </div>
    </div>
  );
}

function Tree({ id, r, dir, tz, seen }: { id: string; r: TraceResult; dir: "backward" | "forward"; tz: string; seen: Set<string> }) {
  const lot = r.lots.find((l) => l.id === id) ?? (r.root.id === id ? r.root : undefined);
  if (!lot) return null;
  const next: TraceEdge[] = r.edges.filter((e) => (dir === "backward" ? e.to === id : e.from === id));
  const loop = seen.has(id);
  const s2 = new Set(seen).add(id);
  return (
    <li className="relative">
      <LotBox lot={lot} tz={tz} />
      {!loop && next.length > 0 && (
        <ul className="ml-6 mt-2 space-y-2 border-l-2 border-ink-200 pl-4">
          {next.map((e) => (
            <li key={`${e.from}-${e.to}-${e.refCode}`}>
              <div className="mb-1 flex flex-wrap items-center gap-1 text-[12px] text-ink-600">
                {dir === "backward" ? <ArrowUpLeft size={14} /> : <ArrowDownRight size={14} />}
                {e.kind === "CONSUME" ? "consumed" : "filled"} {fmt.qty(e.qty, e.uom)} on <span className="mono">{e.refCode}</span>
                {e.lpns.length > 0 && <span className="mono">({e.lpns.slice(0, 6).join(", ")}{e.lpns.length > 6 ? ` +${e.lpns.length - 6}` : ""})</span>}
              </div>
              <ul>
                <Tree id={dir === "backward" ? e.from : e.to} r={r} dir={dir} tz={tz} seen={s2} />
              </ul>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export default async function Trace({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await pageCtxWith("trace.view");
  const params = await searchParams;
  const q = sp(params, "q").trim();
  const tz = ctx.site.timezone;
  const hits = q ? await traceSearch(ctx, q) : [];
  // One match: open its trace straight away (forward for raw materials, a recall; back for products).
  const only = !sp(params, "lot") && new Set(hits.map((h) => h.lotId)).size === 1 ? hits[0] : null;
  const lotId = sp(params, "lot") || only?.lotId || "";
  const dir = (sp(params, "dir") || (only && ["RAW", "PACKAGING"].includes(only.itemType) ? "forward" : "")) === "forward" ? "forward" : "backward";
  const result = lotId && ObjectId.isValid(lotId) ? await trace(ctx, new ObjectId(lotId), dir).catch(() => null) : null;
  const fgLots = result ? result.lots.filter((l) => l.itemType === "FG") : [];
  const customers = result ? [...new Set(result.shipments.map((s) => s.customerName))] : [];
  return (
    <>
      <PageHeader
        title="Traceability"
        subtitle="Scan or type any LPN, AT batch, supplier batch or PO number. Trace back to the supplier, or forward to every batch and customer it reached."
        actions={result && <PrintButton />}
      />
      <form className="no-print mb-4 flex flex-wrap gap-2">
        <input className="input mono max-w-md" name="q" defaultValue={q} placeholder="LPN-..., AUDB-R-..., supplier batch, PO" autoFocus />
        <button className="btn btn-primary">Search</button>
      </form>
      {q && (
        <Card title={`Results for "${q}"`} className="no-print mb-4" pad={false}>
          <Table head={["Found", "Match", "Detail", ""]} empty="Nothing found">
            {hits.map((h) => (
              <tr key={h.kind + h.lotId + h.label}>
                <td>
                  <Pill value={h.kind.replace("_", " ")} tone="muted" />
                </td>
                <td className="mono">{h.label}</td>
                <td>{h.detail}</td>
                <td className="whitespace-nowrap">
                  <Link className="btn btn-sm btn-ghost" href={`/trace?lot=${h.lotId}&dir=backward`}>
                    Trace back
                  </Link>
                  <Link className="btn btn-sm btn-ghost" href={`/trace?lot=${h.lotId}&dir=forward`}>
                    Trace forward
                  </Link>
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
      {lotId && !result && <Empty>That batch was not found.</Empty>}
      {result && (
        <>
          <div className="no-print mb-3 flex gap-2">
            <Link className={`pill ${dir === "backward" ? "pill-info" : "pill-muted"}`} href={`/trace?lot=${lotId}&dir=backward`}>
              Backward: where it came from
            </Link>
            <Link className={`pill ${dir === "forward" ? "pill-info" : "pill-muted"}`} href={`/trace?lot=${lotId}&dir=forward`}>
              Forward: where it went (recall)
            </Link>
          </div>
          {dir === "forward" && (
            <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="Batches reached" value={result.lots.length} />
              <Stat label="Finished goods batches" value={fgLots.length} />
              <Stat label="FG still on site" value={fgLots.reduce((a, l) => a + l.onHand, 0).toLocaleString("en-AU")} hint="units in base UOM" />
              <Stat label="Customers reached" value={customers.length} tone={customers.length ? "danger" : "ok"} />
            </div>
          )}
          <Card title={dir === "backward" ? `Where ${result.root.code} came from` : `Recall report: where ${result.root.code} went`}>
            <ul className="space-y-2">
              <Tree id={result.root.id} r={result} dir={dir} tz={tz} seen={new Set()} />
            </ul>
          </Card>
          {dir === "forward" && (
            <Card title="Shipments to customers" className="mt-4" pad={false}>
              <Table head={["Shipment", "Customer", "Shipped", "Batch", "Product", "Qty", "LPNs"]} empty="Not shipped to any customer">
                {result.shipments.map((s) => (
                  <tr key={s.code + s.lotCode}>
                    <td className="mono">{s.code}</td>
                    <td className="font-semibold">{s.customerName}</td>
                    <td>{fmt.date(s.shippedAt, tz)}</td>
                    <td className="mono">{s.lotCode}</td>
                    <td className="mono">{s.itemCode}</td>
                    <td className="num">{fmt.qty(s.qty, s.uom)}</td>
                    <td className="mono text-[12px]">{s.lpns.join(", ")}</td>
                  </tr>
                ))}
              </Table>
            </Card>
          )}
        </>
      )}
    </>
  );
}
