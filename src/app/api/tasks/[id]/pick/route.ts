import { body, route } from "@/lib/api";
import { confirmPick } from "@/domain/picking";

export const POST = route<{ id: string }>(async ({ ctx }, req, { id }) => {
  const b = await body<{ lpnCode: string; qty?: number | null; toLocationCode?: string | null }>(req);
  return confirmPick(ctx, { ...b, taskId: id });
}, { perm: "pick" });
