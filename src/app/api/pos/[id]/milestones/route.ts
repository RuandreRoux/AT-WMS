import { body, route } from "@/lib/api";
import { addMilestone } from "@/domain/purchase-orders";

export const POST = route<{ id: string }>(async ({ ctx }, req, { id }) => {
  const b = await body<{ type: string; at?: string | null; note?: string | null; eta?: string | null }>(req);
  await addMilestone(ctx, id, b);
}, { perm: "po.manage" });
