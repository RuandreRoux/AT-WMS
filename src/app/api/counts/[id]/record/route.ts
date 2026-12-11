import { body, route } from "@/lib/api";
import { recordCount } from "@/domain/inventory";

export const POST = route<{ id: string }>(async ({ ctx }, req, { id }) => recordCount(ctx, id, await body(req)), { perm: "count" });
