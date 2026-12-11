import { body, route } from "@/lib/api";
import { createSalesOrder } from "@/domain/outbound";

export const POST = route(async ({ ctx }, req) => {
  const so = await createSalesOrder(ctx, await body(req));
  return { _id: so._id.toHexString(), code: so.code };
}, { perm: "ship" });
