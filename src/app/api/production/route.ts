import { body, route } from "@/lib/api";
import { createProductionOrder, type MoInput } from "@/domain/production";

export const POST = route(async ({ ctx }, req) => {
  const mo = await createProductionOrder(ctx, await body<MoInput>(req));
  return { _id: mo._id.toHexString(), code: mo.code };
}, { perm: "production.plan" });
