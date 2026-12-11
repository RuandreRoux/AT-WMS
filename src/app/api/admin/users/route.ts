import { body, route } from "@/lib/api";
import { createUser, type UserInput } from "@/domain/users";

export const POST = route(async ({ ctx }, req) => {
  const u = await createUser(ctx, await body<UserInput>(req));
  return { _id: u._id.toHexString(), username: u.username };
}, { perm: "users.manage" });
