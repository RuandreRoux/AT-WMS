import { body, route } from "@/lib/api";
import { saveInspection, type InspectionPatch } from "@/domain/qc";

export const PATCH = route<{ id: string }>(async ({ ctx }, req, { id }) => {
  const insp = await saveInspection(ctx, id, await body<InspectionPatch>(req));
  return { version: insp.version, outcome: insp.outcome, failures: insp.failures };
}, { perm: "qc.inspect" });
