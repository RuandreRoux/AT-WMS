import { body, route } from "@/lib/api";
import { moveLpn } from "@/domain/inventory";

export const POST = route(async ({ ctx }, req) => {
  const r = await moveLpn(ctx, await body(req));
  return { code: r.lpn.code, locationCode: r.lpn.locationCode, status: r.lpn.status, warnings: r.warnings };
}, { perm: ["move", "putaway"] });
