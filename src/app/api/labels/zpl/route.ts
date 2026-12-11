import { toZpl } from "@/domain/labels";
import { loadLabels, logPrint } from "@/lib/label-jobs";
import { route } from "@/lib/api";

/** ZPL for Zebra printers (203 dpi, 4 × 6 in), for any print request /print/labels accepts. */
export const GET = route(async ({ ctx }, req) => {
  const q = new URL(req.url).searchParams;
  const { type, labels } = await loadLabels(ctx, q);
  await logPrint(ctx, type, labels.map((l) => l.code), "ZPL");
  const zpl = labels.map(toZpl).join("\n");
  return new Response(zpl, {
    headers: {
      "Content-Type": "application/zpl; charset=utf-8",
      "Content-Disposition": `attachment; filename="labels-${type.toLowerCase()}-${Date.now()}.zpl"`,
      "Cache-Control": "no-store",
    },
  });
}, { perm: ["labels.print", "receive", "qc.inspect"] });
