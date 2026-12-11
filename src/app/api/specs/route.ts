import { body, route } from "@/lib/api";
import { saveSpecDraft } from "@/domain/master";

export const POST = route(async ({ ctx }, req) => {
  const { itemId, ...rest } = await body<{ itemId: string } & Parameters<typeof saveSpecDraft>[2]>(req);
  const s = await saveSpecDraft(ctx, itemId, rest);
  return { _id: s._id.toHexString(), version: s.version };
}, { perm: "spec.manage" });
