import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getDb } from "@/db/client";
import { DomainError, type Ctx } from "@/domain/context";
import { can, type Permission } from "@/lib/auth/permissions";
import { clientAddress, currentSession, type SessionInfo } from "@/lib/auth/sessions";

export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const fail = (status: number, error: string, code?: string, details?: unknown) => json({ error, code, details }, status);

/** Turns any thrown error into a JSON answer the screens can show. */
export function errorResponse(err: unknown): NextResponse {
  if (err instanceof DomainError) return fail(err.status, err.message, err.code, err.details);
  if (err instanceof ZodError) {
    const first = err.issues[0];
    const where = first?.path?.length ? `${first.path.join(".")}: ` : "";
    return fail(400, `${where}${first?.message ?? "Invalid input"}`, "INVALID", err.issues.slice(0, 10));
  }
  const code = (err as { code?: number }).code;
  if (code === 121) return fail(400, "The database refused this change because a value is not valid", "VALIDATION");
  if (code === 11000) return fail(409, "That already exists", "DUPLICATE");
  console.error(err);
  return fail(500, "Something went wrong on the server. Please try again.", "SERVER");
}

/**
 * Changes must come from this site. Browsers send Origin on such requests; one from
 * another site is refused (the session cookie is SameSite=Lax as well).
 */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function body<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    const b = await req.json();
    if (typeof b !== "object" || b === null) throw new Error();
    return b as T;
  } catch {
    throw new DomainError("BAD_BODY", "The request was not valid JSON", 400);
  }
}

export interface Handled {
  ctx: Ctx;
  session: SessionInfo;
}

type Opts = { perm?: Permission | Permission[]; duringPasswordChange?: boolean };

/**
 * Wraps a route handler: database, signed-in user with a current site, permission check,
 * same-origin check on changes, and error mapping.
 */
export function route<P = Record<string, string>>(
  fn: (h: Handled, req: Request, params: P) => Promise<unknown>,
  opts: Opts = {},
) {
  return async (req: Request, context: { params: Promise<P> }): Promise<NextResponse> => {
    try {
      if (req.method !== "GET" && req.method !== "HEAD" && !sameOrigin(req)) return fail(403, "Request refused", "ORIGIN");
      const db = await getDb();
      const session = await currentSession(db);
      if (!session) return fail(401, "Sign in to continue", "SIGNED_OUT");
      if (session.user.mustChangePassword && !opts.duringPasswordChange) return fail(403, "Choose a new password to continue", "PASSWORD_CHANGE");
      if (!session.site) return fail(403, "You have no site assigned. Ask an administrator.", "NO_SITE");
      const perms = opts.perm ? (Array.isArray(opts.perm) ? opts.perm : [opts.perm]) : [];
      if (perms.length && !perms.some((p) => can(session.user.role, p))) return fail(403, "You do not have permission to do this", "FORBIDDEN");
      const ctx: Ctx = { db, user: session.user, site: session.site, ip: await clientAddress() };
      const result = await fn({ ctx, session }, req, (await context.params) ?? ({} as P));
      if (result instanceof NextResponse || result instanceof Response) return result as NextResponse;
      return json(result ?? { ok: true });
    } catch (err) {
      return errorResponse(err);
    }
  };
}
