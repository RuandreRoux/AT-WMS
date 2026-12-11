import { body, route } from "@/lib/api";
import { updatePo, type PoPatch } from "@/domain/purchase-orders";

export const PATCH = route<{ id: string }>(async ({ ctx }, req, { id }) => {
  await updatePo(ctx, id, await body<PoPatch>(req));
}, { perm: "po.manage" });
