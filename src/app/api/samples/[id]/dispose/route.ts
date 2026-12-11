import { body, route } from "@/lib/api";
import { disposeSample } from "@/domain/qc";

export const POST = route<{ id: string }>(async ({ ctx }, req, { id }) => {
  const b = await body<{ note?: string }>(req);
  await disposeSample(ctx, id, b.note);
}, { perm: "qc.inspect" });
