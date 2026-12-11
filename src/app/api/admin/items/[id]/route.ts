import { body, route } from "@/lib/api";
import { updateItem } from "@/domain/master";

export const PATCH = route<{ id: string }>(async ({ ctx }, req, { id }) => {
  await updateItem(ctx, id, await body(req));
}, { perm: "master.manage" });
