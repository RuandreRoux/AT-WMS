import { body, route } from "@/lib/api";
import { updateSettings } from "@/domain/master";

export const PUT = route(async ({ ctx }, req) => {
  await updateSettings(ctx, await body(req));
}, { perm: "master.manage" });
