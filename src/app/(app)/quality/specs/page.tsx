import Link from "next/link";
import { col } from "@/db/collections";
import { escapeRegex } from "@/domain/context";
import { Card, fmt, PageHeader, Pill, Table } from "@/components/ui";
import { pageCtxWith, sp } from "@/lib/page";
import { QualityTabs } from "../QualityTabs";

export const metadata = { title: "Specifications" };

export default async function Specs({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await pageCtxWith(["qc.inspect", "qc.release", "spec.manage"]);
  const q = sp(await searchParams, "q").trim();
  const c = col(ctx.db);
  const rx = q ? new RegExp(escapeRegex(q), "i") : null;
  const items = await c.items.find({ active: true, type: { $in: ["RAW", "BULK", "FG"] }, ...(rx ? { $or: [{ code: rx }, { name: rx }] } : {}) }).sort({ type: 1, name: 1 }).toArray();
  const specs = await c.qcSpecs.find({ itemId: { $in: items.map((i) => i._id) }, status: { $in: ["APPROVED", "DRAFT"] } }).toArray();
  return (
    <>
      <PageHeader
        title="Specifications"
        subtitle="Versioned QC limits per item. Inspections copy the approved version at the time of receipt, so a later change never rewrites history."
        actions={
          <Link className="btn btn-ghost" href="/admin/import">
            Import RAW_DETAILS
          </Link>
        }
      />
      <QualityTabs current="/quality/specs" />
      <form className="mb-3">
        <input className="input max-w-sm" name="q" defaultValue={q} placeholder="Search item code or name" />
      </form>
      <Card pad={false}>
        <Table head={["Item", "Type", "Approved", "Parameters", "Draft", "Flags"]}>
          {items.map((i) => {
            const ap = specs.find((s) => s.itemId.equals(i._id) && s.status === "APPROVED");
            const dr = specs.find((s) => s.itemId.equals(i._id) && s.status === "DRAFT");
            return (
              <tr key={i._id.toHexString()}>
                <td>
                  <Link className="link" href={`/quality/specs/${i._id}`}>
                    {i.name}
                  </Link>
                  <div className="mono text-[11px] text-ink-600">{i.code}</div>
                </td>
                <td>{i.type}</td>
                <td>{ap ? `v${ap.version} · ${fmt.date(ap.effectiveFrom)}` : <Pill value="NONE" tone="warn" />}</td>
                <td className="text-[12px]">{ap?.parameters.map((p) => p.code).join(", ")}</td>
                <td>{dr ? <Pill value={`DRAFT v${dr.version}`} tone="info" /> : ""}</td>
                <td className="text-[11px] text-[#8a5800]">{i.dataFlags.join("; ")}</td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </>
  );
}
