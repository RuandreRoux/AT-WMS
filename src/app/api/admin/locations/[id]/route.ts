import { body, route } from "@/lib/api";
import { updateLocation } from "@/domain/master";

export const PATCH = route<{ id: string }>(async ({ ctx }, req, { id }) => {
  await updateLocation(ctx, id, await body(req));
}, { perm: "master.manage" });
