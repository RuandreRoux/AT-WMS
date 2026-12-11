import { body, route } from "@/lib/api";
import { resetPassword } from "@/domain/users";

export const POST = route<{ id: string }>(async ({ ctx }, req, { id }) => {
  const b = await body<{ password: string }>(req);
  await resetPassword(ctx, id, String(b.password ?? ""));
}, { perm: "users.manage" });
