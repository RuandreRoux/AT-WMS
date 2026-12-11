import { body, route } from "@/lib/api";
import { rejectSignUp, updateUser, type UserPatch } from "@/domain/users";

export const PATCH = route<{ id: string }>(async ({ ctx }, req, { id }) => {
  await updateUser(ctx, id, await body<UserPatch>(req));
}, { perm: "users.manage" });

/** Rejects a sign-up that is waiting for approval. Approved accounts are disabled, never deleted. */
export const DELETE = route<{ id: string }>(async ({ ctx }, _req, { id }) => {
  await rejectSignUp(ctx, id);
}, { perm: "users.manage" });
