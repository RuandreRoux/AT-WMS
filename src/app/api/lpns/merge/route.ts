import { body, route } from "@/lib/api";
import { mergeLpns } from "@/domain/inventory";

export const POST = route(async ({ ctx }, req) => {
  return (await mergeLpns(ctx, await body(req))) ?? { ok: true };
}, { perm: "move" });
