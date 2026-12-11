import { body, route } from "@/lib/api";
import { createSite } from "@/domain/master";

export const POST = route(async ({ ctx }, req) => ({ _id: (await createSite(ctx, await body(req))).toHexString() }), { perm: "master.manage" });
