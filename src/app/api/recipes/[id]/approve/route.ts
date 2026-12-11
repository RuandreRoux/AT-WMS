import { route } from "@/lib/api";
import { approveRecipe } from "@/domain/master";

export const POST = route<{ id: string }>(async ({ ctx }, _req, { id }) => {
  await approveRecipe(ctx, id);
}, { perm: "production.verify" });
