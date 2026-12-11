import { route } from "@/lib/api";
import { submitCount } from "@/domain/inventory";

export const POST = route<{ id: string }>(async ({ ctx }, _req, { id }) => {
  await submitCount(ctx, id);
}, { perm: "count" });
