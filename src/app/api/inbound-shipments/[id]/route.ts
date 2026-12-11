import { body, route } from "@/lib/api";
import { updateInboundShipment } from "@/domain/purchase-orders";

export const PATCH = route<{ id: string }>(async ({ ctx }, req, { id }) => {
  await updateInboundShipment(ctx, id, await body(req));
}, { perm: "po.manage" });
