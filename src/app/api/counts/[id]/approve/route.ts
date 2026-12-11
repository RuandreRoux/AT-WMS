import { route } from "@/lib/api";
import { approveCount } from "@/domain/inventory";

export const POST = route<{ id: string }>(async ({ ctx }, _req, { id }) => approveCount(ctx, id), { perm: "count.approve" });
