import { body, route } from "@/lib/api";
import { updateUser, type UserPatch } from "@/domain/users";

export const PATCH = route<{ id: string }>(async ({ ctx }, req, { id }) => {
  await updateUser(ctx, id, await body<UserPatch>(req));
}, { perm: "users.manage" });
