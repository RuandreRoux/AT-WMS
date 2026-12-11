import { ObjectId } from "mongodb";
import { body, route } from "@/lib/api";
import { DomainError } from "@/domain/context";
import { setSessionSite } from "@/lib/auth/sessions";

export const PUT = route(async ({ ctx, session }, req) => {
  const { siteId } = await body<{ siteId: string }>(req);
  if (!siteId || !ObjectId.isValid(siteId)) throw new DomainError("BAD_SITE", "Choose a site");
  const site = await setSessionSite(ctx.db, session.sessionId, ctx.user, new ObjectId(siteId));
  if (!site) throw new DomainError("FORBIDDEN", "You do not have access to that site", 403);
  return { site: { code: site.code, name: site.name } };
});
