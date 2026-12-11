import { body, route } from "@/lib/api";
import { closePo } from "@/domain/purchase-orders";

export const POST = route<{ id: string }>(async ({ ctx }, req, { id }) => {
  const b = await body<{ mode: "CLOSE" | "CANCEL"; note: string }>(req);
  await closePo(ctx, id, b.mode === "CANCEL" ? "CANCEL" : "CLOSE", String(b.note ?? ""));
}, { perm: "po.manage" });
