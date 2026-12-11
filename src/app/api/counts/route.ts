import { body, route } from "@/lib/api";
import { createCount } from "@/domain/inventory";

export const POST = route(async ({ ctx }, req) => {
  const b = await body<{ locationCodes: string[] | string; blind?: boolean }>(req);
  const list = Array.isArray(b.locationCodes) ? b.locationCodes : String(b.locationCodes ?? "").split(/[\s,;]+/).filter(Boolean);
  const doc = await createCount(ctx, { locationCodes: list, blind: b.blind !== false });
  return { _id: doc._id.toHexString(), code: doc.code };
}, { perm: "count" });
