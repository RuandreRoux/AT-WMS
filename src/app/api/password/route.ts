import { body, route } from "@/lib/api";
import { changeOwnPassword } from "@/domain/users";

export const POST = route(
  async ({ ctx, session }, req) => {
    const b = await body<{ current: string; next: string }>(req);
    await changeOwnPassword(ctx, session.sessionId, String(b.current ?? ""), String(b.next ?? ""));
    return { ok: true };
  },
  { duringPasswordChange: true },
);
