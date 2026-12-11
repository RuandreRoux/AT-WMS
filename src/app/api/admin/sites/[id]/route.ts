import { body, route } from "@/lib/api";
import { updateSite } from "@/domain/master";

export const PATCH = route<{ id: string }>(async ({ ctx }, req, { id }) => {
  await updateSite(ctx, id, await body(req));
}, { perm: "master.manage" });
