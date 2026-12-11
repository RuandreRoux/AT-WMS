import { body, route } from "@/lib/api";
import { cancelSalesOrder } from "@/domain/outbound";

export const POST = route<{ id: string }>(async ({ ctx }, req, { id }) => {
  await cancelSalesOrder(ctx, id, await body(req));
}, { perm: "ship" });
