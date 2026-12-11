import { body, route } from "@/lib/api";
import { adjustLpn } from "@/domain/inventory";

export const POST = route(async ({ ctx }, req) => adjustLpn(ctx, await body(req)), { perm: "inventory.adjust" });
