import { body, fail, route } from "@/lib/api";
import { updateSimple } from "@/domain/master";
import { REF_KINDS, shape } from "../../kinds";

export const PATCH = route<{ kind: string; id: string }>(async ({ ctx }, req, { kind, id }) => {
  const k = REF_KINDS[kind];
  if (!k) return fail(404, "Unknown list", "NOT_FOUND");
  await updateSimple(ctx, k, id, shape(await body(req)));
}, { perm: "master.manage" });
