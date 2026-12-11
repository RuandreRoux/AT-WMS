import { body, route } from "@/lib/api";
import { approveUser, type ApproveInput } from "@/domain/users";

export const POST = route<{ id: string }>(async ({ ctx }, req, { id }) => {
  const u = await approveUser(ctx, id, await body<ApproveInput>(req));
  return { username: u.username, name: u.name };
}, { perm: "users.manage" });
