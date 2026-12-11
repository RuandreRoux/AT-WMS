import Link from "next/link";
import { col } from "@/db/collections";
import { Action } from "@/components/forms";
import { Card, fmt, PageHeader, Pill, Table } from "@/components/ui";
import { can } from "@/lib/auth/permissions";
import { pageCtxWith, sp } from "@/lib/page";
import { escapeRegex } from "@/domain/context";
import { QualityTabs } from "../QualityTabs";

export const metadata = { title: "Sampling logbook" };

export default async function Samples({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await pageCtxWith(["qc.inspect", "qc.release", "hold.manage"]);
  const params = await searchParams;
  const tab = sp(params, "tab") || "kept";
  const q = sp(params, "q").trim();
  const filter: Record<string, unknown> = { siteId: ctx.site._id };
  if (tab === "kept") filter.disposedAt = null;
  if (tab === "due") Object.assign(filter, { disposedAt: null, retainUntil: { $lte: new Date() } });
  if (tab === "disposed") filter.disposedAt = { $ne: null };
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    filter.$or = [{ code: rx }, { lotCode: rx }, { itemName: rx }, { itemCode: rx }, { supplierBatch: rx }, { poNumber: rx }];
  }
  const samples = await col(ctx.db).samples.find(filter).sort({ createdAt: -1 }).limit(300).toArray();
  const tz = ctx.site.timezone;
  const canDispose = can(ctx.user.role, "qc.inspect");
  return (
    <>
      <PageHeader
        title="Sampling logbook"
        subtitle="Every sample taken, with its retention location. Retention samples are kept for 2 years."
        actions={
          <a className="btn btn-ghost" download href="/api/export/samples">
            Export CSV
          </a>
        }
      />
      <QualityTabs current="/quality/samples" />
      <form className="mb-3 flex flex-wrap items-center gap-2">
        {[
          ["kept", "Kept"],
          ["due", "Due for disposal"],
          ["disposed", "Disposed"],
          ["all", "All"],
        ].map(([k, l]) => (
          <Link key={k} className={`pill ${tab === k ? "pill-info" : "pill-muted"}`} href={`/quality/samples?tab=${k}`}>
            {l}
          </Link>
        ))}
        <input type="hidden" name="tab" value={tab} />
        <input className="input max-w-xs" name="q" defaultValue={q} placeholder="Search sample, batch, item, PO" />
      </form>
      <Card pad={false}>
        <Table head={["Sample", "Date", "Item", "Financial code", "Supplier / batch", "PO", "AT batch", "Amount", "Location", "Keep until", ""]} empty="No samples">
          {samples.map((s) => {
            const due = !s.disposedAt && s.retainUntil <= new Date();
            return (
              <tr key={s._id.toHexString()}>
                <td className="mono">
                  {s.code}
                  <div className="text-[11px] text-ink-600">{s.type}</div>
                </td>
                <td>{fmt.date(s.createdAt, tz)}</td>
                <td>{s.itemName}</td>
                <td className="mono">{s.financialCode}</td>
                <td>
                  {s.supplierName}
                  <div className="mono text-[11px]">{s.supplierBatch}</div>
                </td>
                <td className="mono">{s.poNumber}</td>
                <td>
                  <Link className="link mono" href={`/inventory/lots/${s.lotId}`}>
                    {s.lotCode}
                  </Link>
                </td>
                <td className="num">
                  {s.amount} {s.unit}
                </td>
                <td className="mono">{s.locationCode}</td>
                <td>{s.disposedAt ? <Pill value="DISPOSED" tone="muted" /> : <span className={due ? "font-semibold text-danger" : ""}>{fmt.date(s.retainUntil, tz)}</span>}</td>
                <td className="whitespace-nowrap">
                  <a className="btn btn-sm btn-ghost" href={`/print/labels?sample=${s._id}`} target="_blank" rel="noreferrer">
                    Label
                  </a>
                  {canDispose && !s.disposedAt && (
                    <Action
                      label="Dispose"
                      className="btn btn-sm btn-ghost"
                      url={`/api/samples/${s._id}/dispose`}
                      submitLabel="Record disposal"
                      intro={due ? undefined : "This sample is still inside its retention period. Only a QC manager can dispose of it early."}
                      fields={[{ name: "note", label: "Note", type: "text" }]}
                    />
                  )}
                </td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </>
  );
}
