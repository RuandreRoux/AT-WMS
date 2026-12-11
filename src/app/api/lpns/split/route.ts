import { body, route } from "@/lib/api";
import { splitLpn } from "@/domain/inventory";

export const POST = route(async ({ ctx }, req) => {
  const child = await splitLpn(ctx, await body(req));
  return { code: child.code, qty: child.qty };
}, { perm: "move" });
