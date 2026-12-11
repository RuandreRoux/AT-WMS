import { route } from "@/lib/api";
import { approveSpec } from "@/domain/master";

export const POST = route<{ id: string }>(async ({ ctx }, _req, { id }) => {
  await approveSpec(ctx, id);
}, { perm: "spec.manage" });
