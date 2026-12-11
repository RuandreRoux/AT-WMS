import { body, fail, route } from "@/lib/api";
import { createSimple } from "@/domain/master";
import { REF_KINDS, shape } from "../kinds";

export const POST = route<{ kind: string }>(async ({ ctx }, req, { kind }) => {
  const k = REF_KINDS[kind];
  if (!k) return fail(404, "Unknown list", "NOT_FOUND");
  return { _id: (await createSimple(ctx, k, shape(await body(req)))).toHexString() };
}, { perm: "master.manage" });
