import { body, route } from "@/lib/api";
import { generateLocations } from "@/domain/master";

export const POST = route(async ({ ctx }, req) => {
  const r = await generateLocations(ctx, await body(req));
  return { created: r.created, skipped: r.skipped, first: r.codes[0], last: r.codes[r.codes.length - 1] };
}, { perm: "master.manage" });
