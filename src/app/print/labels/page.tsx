import Link from "next/link";
import { LabelView } from "@/components/LabelView";
import { PrintButton } from "@/components/PrintButton";
import { loadLabels, logPrint } from "@/lib/label-jobs";
import { pageCtxWith } from "@/lib/page";

export const metadata = { title: "Print labels" };

export default async function PrintLabels({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await pageCtxWith(["labels.print", "receive", "qc.inspect"]);
  const raw = await searchParams;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(raw)) for (const x of Array.isArray(v) ? v : v ? [v] : []) q.append(k, x);
  const { type, labels } = await loadLabels(ctx, q);
  await logPrint(ctx, type, labels.map((l) => l.code), "HTML");
  return (
    <>
      <style>{`@page { size: 100mm 150mm; margin: 0; }`}</style>
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-ink-200 bg-white px-4 py-3">
        <b>
          {labels.length} label{labels.length === 1 ? "" : "s"}
        </b>
        <span className="text-[13px] text-ink-600">100 × 150 mm. In the print dialog choose the label printer, scale 100%, no margins.</span>
        <PrintButton label="Print" />
        <a className="btn btn-ghost" href={`/api/labels/zpl?${q}`}>
          Download ZPL (Zebra)
        </a>
        <Link className="btn btn-ghost" href="/labels">
          Labels
        </Link>
      </div>
      {labels.length === 0 ? (
        <p className="p-8 text-center">Nothing to print.</p>
      ) : (
        <div className="label-sheet">
          {labels.map((m, i) => (
            <LabelView key={`${m.code}-${i}`} m={m} />
          ))}
        </div>
      )}
    </>
  );
}
