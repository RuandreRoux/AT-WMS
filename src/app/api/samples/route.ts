import { body, route } from "@/lib/api";
import { takeSample } from "@/domain/qc";

export const POST = route(async ({ ctx }, req) => {
  const s = await takeSample(ctx, await body(req));
  return { _id: s._id.toHexString(), code: s.code };
}, { perm: "qc.inspect" });
