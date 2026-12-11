import { body, route } from "@/lib/api";
import { placeHold } from "@/domain/qc";

export const POST = route(async ({ ctx }, req) => {
  const h = await placeHold(ctx, await body(req));
  return { _id: h._id.toHexString(), targetCode: h.targetCode };
}, { perm: "hold.manage" });
