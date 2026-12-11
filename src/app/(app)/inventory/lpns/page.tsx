import Link from "next/link";
import { col } from "@/db/collections";
import { escapeRegex } from "@/domain/context";
import { Card, fmt, PageHeader, Pill, Table } from "@/components/ui";
import { pageCtx, sp } from "@/lib/page";
import { InventoryTabs } from "../InventoryTabs";

export const metadata = { title: "LPNs" };

export default async function Lpns({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await pageCtx();
  const params = await searchParams;
  const q = sp(params, "q").trim();
  const qc = sp(params, "qc");
  const status = sp(params, "status");
  const item = sp(params, "item");
  const loc = sp(params, "loc");
  const filter: Record<string, unknown> = { siteId: ctx.site._id, status: status ? status : { $in: ["RECEIVED", "STORED", "STAGED"] } };
  if (qc) filter.qcStatus = qc;
  if (item) filter.itemCode = item;
  if (loc) filter.locationCode = loc;
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    filter.$or = [{ code: rx }, { itemName: rx }, { itemCode: rx }, { lotCode: rx }, { locationCode: rx }];
  }
  const lpns = await col(ctx.db).lpns.find(filter).sort({ code: -1 }).limit(500).toArray();
  const qs = (patch: Record<string, string>) => {
    const u = new URLSearchParams({ ...(q && { q }), ...(qc && { qc }), ...(status && { status }), ...(item && { item }), ...(loc && { loc }), ...patch });
    for (const [k, v] of [...u.entries()]) if (!v) u.delete(k);
    return `/inventory/lpns?${u}`;
  };
  return (
    <>
      <PageHeader
        title="LPNs"
        subtitle="Every pallet, IBC, drum or bag has its own LPN. Scan it to see where it is and whether it may be used."
        actions={
          <a className="btn btn-ghost" download href={`/api/export/lpns?${new URLSearchParams({ ...(qc && { qc }), ...(status && { status }) })}`}>
            Export CSV
          </a>
        }
      />
      <InventoryTabs current="/inventory/lpns" />
      <form className="mb-3 flex flex-wrap items-center gap-2">
        <input className="input max-w-xs" name="q" defaultValue={q} placeholder="LPN, item, batch, location" />
        {qc && <input type="hidden" name="qc" value={qc} />}
        {item && <input type="hidden" name="item" value={item} />}
        <button className="btn btn-ghost">Search</button>
        <span className="mx-2 h-5 w-px bg-ink-200" />
        {["", "RELEASED", "QUARANTINE", "ON_HOLD", "REJECTED", "EXPIRED"].map((s) => (
          <Link key={s} className={`pill ${qc === s ? "pill-info" : "pill-muted"}`} href={qs({ qc: s })}>
            {s ? s.replace("_", " ") : "Any QC"}
          </Link>
        ))}
        <span className="mx-2 h-5 w-px bg-ink-200" />
        {["", "RECEIVED", "STAGED", "CONSUMED", "SHIPPED"].map((s) => (
          <Link key={s} className={`pill ${status === s ? "pill-info" : "pill-muted"}`} href={qs({ status: s })}>
            {s || "In stock"}
          </Link>
        ))}
        {(item || loc) && (
          <Link className="pill pill-warn" href={qs({ item: "", loc: "" })}>
            {item || loc} ✕
          </Link>
        )}
      </form>
      <Card pad={false}>
        <Table head={["LPN", "Item", "AT batch", "Qty", "Packaging", "Location", "Status", "QC", "Received"]} empty="No LPNs match">
          {lpns.map((l) => (
            <tr key={l._id.toHexString()}>
              <td>
                <Link className="link mono" href={`/inventory/lpns/${l.code}`}>
                  {l.code}
                </Link>
              </td>
              <td>
                {l.itemName}
                <div className="mono text-[11px] text-ink-600">{l.itemCode}</div>
              </td>
              <td>
                <Link className="link mono" href={`/inventory/lots/${l.lotId}`}>
                  {l.lotCode}
                </Link>
              </td>
              <td className="num">
                {fmt.qty(l.qty, l.uom)}
                {l.allocatedQty > 0 && <div className="text-[11px] text-ink-600">{fmt.qty(l.allocatedQty)} reserved</div>}
              </td>
              <td className="text-[12px]">{l.containerCode ? `${l.units ? `${l.units} × ` : ""}${l.containerCode}` : "-"}</td>
              <td>
                <Link className="link mono" href={`/inventory/locations/${l.locationCode}`}>
                  {l.locationCode}
                </Link>
              </td>
              <td>
                <Pill value={l.status} />
              </td>
              <td>
                <Pill value={l.qcStatus} />
                {l.holdCount > 0 && <Pill value="HOLD" tone="danger" />}
              </td>
              <td className="text-[12px]">{fmt.date(l.createdAt, ctx.site.timezone)}</td>
            </tr>
          ))}
        </Table>
      </Card>
      {lpns.length === 500 && <p className="mt-2 text-[12px] text-ink-600">Showing the first 500. Narrow the search to see more.</p>}
    </>
  );
}
