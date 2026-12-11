import { body, route } from "@/lib/api";
import { changeLotStatus } from "@/domain/qc";

export const POST = route<{ id: string }>(async ({ ctx }, req, { id }) => {
  await changeLotStatus(ctx, id, await body(req));
}, { perm: "qc.release" });
