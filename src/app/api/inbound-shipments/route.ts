import { body, route } from "@/lib/api";
import { createInboundShipment, type ShipmentInput } from "@/domain/purchase-orders";

export const POST = route(async ({ ctx }, req) => {
  const s = await createInboundShipment(ctx, await body<ShipmentInput>(req));
  return { id: s._id.toHexString(), code: s.code };
}, { perm: "po.manage" });
