import { body, route } from "@/lib/api";
import { saveRecipeDraft } from "@/domain/master";

export const POST = route(async ({ ctx }, req) => {
  const r = await saveRecipeDraft(ctx, await body(req));
  return { _id: r._id.toHexString(), code: r.code, version: r.version };
}, { perm: ["production.plan", "master.manage"] });
