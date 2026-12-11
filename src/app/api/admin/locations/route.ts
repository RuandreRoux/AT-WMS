import { body, route } from "@/lib/api";
import { createLocation } from "@/domain/master";

export const POST = route(async ({ ctx }, req) => {
  await createLocation(ctx, await body(req));
}, { perm: "master.manage" });
