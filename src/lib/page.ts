import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/db/client";
import type { Ctx } from "@/domain/context";
import { can, type Permission } from "@/lib/auth/permissions";
import { currentSession, sitesForUser } from "@/lib/auth/sessions";

/** The signed-in user's context for a server page. Sends them to sign in if needed. */
export const pageCtx = cache(async (): Promise<Ctx & { sessionId: string }> => {
  const db = await getDb();
  const session = await currentSession(db);
  if (!session) redirect("/login");
  if (session.user.mustChangePassword) redirect("/password");
  if (!session.site) redirect("/no-site");
  return { db, user: session.user, site: session.site, sessionId: session.sessionId };
});

/** Like pageCtx, but also requires a permission (shows the "no access" page otherwise). */
export async function pageCtxWith(perm: Permission | Permission[]) {
  const ctx = await pageCtx();
  const perms = Array.isArray(perm) ? perm : [perm];
  if (!perms.some((p) => can(ctx.user.role, p))) redirect("/no-access");
  return ctx;
}

export const userSites = cache(async () => {
  const ctx = await pageCtx();
  return sitesForUser(ctx.db, ctx.user);
});

/** Search params helper: first value as string. */
export function sp(params: Record<string, string | string[] | undefined>, key: string): string {
  const v = params[key];
  return (Array.isArray(v) ? v[0] : v) ?? "";
}
