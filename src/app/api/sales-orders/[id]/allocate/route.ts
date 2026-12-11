import { route } from "@/lib/api";
import { allocateSalesOrder } from "@/domain/outbound";

export const POST = route<{ id: string }>(async ({ ctx }, _req, { id }) => {
  const r = await allocateSalesOrder(ctx, id);
  return { shortages: r.shortages, short: r.shortages.length ? r.shortages.map((s: { itemCode: string; short: number }) => `${s.itemCode} ${s.short}`).join(", ") : "none" };
}, { perm: "ship" });
