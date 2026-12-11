import { body, route } from "@/lib/api";
import { decideInspection } from "@/domain/qc";
import type { Decision } from "@/domain/qc-rules";

export const POST = route<{ id: string }>(async ({ ctx }, req, { id }) => {
  const b = await body<{ decision: Decision; concession?: boolean; reason?: string | null; password: string }>(req);
  const insp = await decideInspection(ctx, id, b);
  return { decision: insp.decision, lotCode: insp.lotCode };
}, { perm: "qc.release" });
