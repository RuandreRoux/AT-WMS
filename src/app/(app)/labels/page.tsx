import { col } from "@/db/collections";
import { Card, fmt, PageHeader, Pill, Table } from "@/components/ui";
import { pageCtxWith } from "@/lib/page";

export const metadata = { title: "Labels" };

function Form({ param, label, placeholder, help }: { param: string; label: string; placeholder: string; help?: string }) {
  return (
    <form action="/print/labels" target="_blank" className="flex flex-wrap items-end gap-2">
      <label className="block min-w-64 flex-1">
        <span className="caps mb-1 block">{label}</span>
        <input className="input mono" name={param} placeholder={placeholder} required />
        {help && <span className="mt-0.5 block text-[11px] text-ink-600">{help}</span>}
      </label>
      <button className="btn btn-primary">Print</button>
    </form>
  );
}

export default async function Labels() {
  const ctx = await pageCtxWith("labels.print");
  const c = col(ctx.db);
  const [zones, jobs, releasedLots] = await Promise.all([
    c.locations.distinct("zone", { siteId: ctx.site._id, active: true }),
    c.printJobs.find({ siteId: ctx.site._id }).sort({ at: -1 }).limit(50).toArray(),
    c.lots.find({ siteId: ctx.site._id, qcStatus: "RELEASED" }).sort({ updatedAt: -1 }).limit(30).toArray(),
  ]);
  return (
    <>
      <PageHeader title="Labels" subtitle="100 × 150 mm labels with Code 128 and QR. Print from the browser, or download ZPL for Zebra printers. Every print and reprint is logged." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="LPN labels">
          <div className="space-y-3">
            <Form param="lpn" label="LPN codes" placeholder="LPN-AUDB-00000001, LPN-AUDB-00000002" help="One or more, separated by commas" />
          </div>
        </Card>
        <Card title="Location labels">
          <form action="/print/labels" target="_blank" className="flex flex-wrap items-end gap-2">
            <label className="block min-w-48 flex-1">
              <span className="caps mb-1 block">Zone</span>
              <select className="input" name="locations">
                <option value="ALL">All locations</option>
                {zones.sort().map((z) => (
                  <option key={z}>{z}</option>
                ))}
              </select>
            </label>
            <button className="btn btn-primary">Print zone</button>
          </form>
          <div className="mt-3">
            <Form param="location" label="Or specific locations" placeholder="RM-A-01-1, BULK-01" />
          </div>
        </Card>
        <Card title="QC RELEASED stickers" pad={false}>
          <Table head={["Batch", "Item", "Released", ""]} empty="No released batches">
            {releasedLots.map((l) => {
              const ev = [...l.statusHistory].reverse().find((h) => h.status === "RELEASED");
              return (
                <tr key={l._id.toHexString()}>
                  <td className="mono">{l.code}</td>
                  <td>{l.itemName}</td>
                  <td className="text-[12px]">{ev ? `${ev.by}, ${fmt.date(ev.at, ctx.site.timezone)}` : "-"}</td>
                  <td>
                    <a className="btn btn-sm btn-ghost" href={`/print/labels?released=${l._id}`} target="_blank" rel="noreferrer">
                      Print
                    </a>
                  </td>
                </tr>
              );
            })}
          </Table>
        </Card>
        <Card title="Print log" pad={false}>
          <Table head={["When", "Type", "Labels", "Format", "By"]} empty="Nothing printed yet">
            {jobs.map((j) => (
              <tr key={j._id.toHexString()}>
                <td className="text-[12px]">{fmt.dateTime(j.at, ctx.site.timezone)}</td>
                <td>
                  {j.labelType} {j.reprint && <Pill value="REPRINT" tone="warn" />}
                </td>
                <td className="mono text-[11px]">
                  {j.codes.slice(0, 3).join(", ")}
                  {j.codes.length > 3 ? ` +${j.codes.length - 3}` : ""}
                </td>
                <td>{j.format}</td>
                <td>{j.userName}</td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
    </>
  );
}
