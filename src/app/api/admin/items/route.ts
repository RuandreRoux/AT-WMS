import { body, route } from "@/lib/api";
import { createItem } from "@/domain/master";

export const POST = route(async ({ ctx }, req) => ({ _id: (await createItem(ctx, await body(req))).toHexString() }), { perm: "master.manage" });
