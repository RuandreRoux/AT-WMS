import { body, route } from "@/lib/api";
import { releaseHold } from "@/domain/qc";

export const POST = route<{ id: string }>(async ({ ctx }, req, { id }) => {
  const b = await body<{ note: string }>(req);
  await releaseHold(ctx, id, b.note);
}, { perm: "hold.manage" });
