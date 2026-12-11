import { route } from "@/lib/api";
import { cancelTask } from "@/domain/inventory";

export const POST = route<{ id: string }>(async ({ ctx }, _req, { id }) => {
  await cancelTask(ctx, id);
}, { perm: "move" });
