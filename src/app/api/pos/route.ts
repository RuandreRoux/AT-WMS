import { body, route } from "@/lib/api";
import { createPo, type PoInput } from "@/domain/purchase-orders";

export const POST = route(async ({ ctx }, req) => {
  const po = await createPo(ctx, await body<PoInput>(req));
  return { id: po._id.toHexString(), poNumber: po.poNumber };
}, { perm: "po.manage" });
