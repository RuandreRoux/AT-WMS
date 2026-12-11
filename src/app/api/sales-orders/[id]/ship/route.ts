import { body, route } from "@/lib/api";
import { DISPATCH_CHECKS, shipSalesOrder } from "@/domain/outbound";

export const POST = route<{ id: string }>(async ({ ctx }, req, { id }) => {
  const b = await body<Record<string, unknown>>(req);
  const checklist = Object.fromEntries(DISPATCH_CHECKS.map((ch) => [ch.key, b[ch.key] === true || (b.checklist as Record<string, boolean> | undefined)?.[ch.key] === true]));
  const sh = await shipSalesOrder(ctx, id, { checklist, carrier: (b.carrier as string) ?? null, vehicleRef: (b.vehicleRef as string) ?? null, password: String(b.password ?? "") });
  return { _id: sh._id.toHexString(), code: sh.code };
}, { perm: "ship.approve" });
