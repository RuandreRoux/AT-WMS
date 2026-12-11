/**
 * Pure quality rules, shared by the server and the inspection screen. They mirror the
 * Incoming QC form (QC-INC-AU-DB):
 *  - Delivery & identification: delivery note, product and supplier must match.
 *  - Packaging integrity: no tears/holes/leaks, no moisture damage, no contamination,
 *    and a photograph must be taken.
 *  - Nutrient analysis: the COA value must lie within the spec value ± tolerance (20%).
 *  - Visual: colour as received, colour of a 1% solution, pH of a 1% solution.
 *  - "All must match to change Status": only a fully passing inspection can be released.
 */
import type { InspectionDoc, InspectionResult, SpecParameter } from "@/db/types";

export const DEFAULT_TOLERANCE_PCT = 20;

/** Lower/upper limits for a nutrient target, e.g. Ca 0.278 at 20% -> 0.2224 to 0.3336. */
export function limitsFor(target: number, tolerancePct: number): { lower: number; upper: number } {
  const f = tolerancePct / 100;
  const r = (n: number) => Math.round(n * 1e6) / 1e6;
  return { lower: r(target * (1 - f)), upper: r(target * (1 + f)) };
}

/** Parses ranges like "2.4 - 3.2", "5.0–6.0" or "10.5–11.5". Returns null if it is not a range. */
export function parseRange(text: string | null | undefined): { lower: number; upper: number } | null {
  if (!text) return null;
  const m = String(text)
    .replace(/[‒–—−]/g, "-")
    .match(/(-?\d+(?:\.\d+)?)\s*(?:-|to)\s*(-?\d+(?:\.\d+)?)/i);
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return { lower: Math.min(a, b), upper: Math.max(a, b) };
}

/** Builds the result rows for a new inspection from the approved spec. */
export function resultsFromSpec(parameters: SpecParameter[], defaultTolerancePct = DEFAULT_TOLERANCE_PCT): InspectionResult[] {
  return parameters.map((p) => {
    let lower = p.lower ?? null;
    let upper = p.upper ?? null;
    if (p.kind === "NUMERIC" && typeof p.target === "number" && (lower === null || upper === null)) {
      ({ lower, upper } = limitsFor(p.target, p.tolerancePct ?? defaultTolerancePct));
    }
    return {
      code: p.code,
      name: p.name,
      unit: p.unit,
      kind: p.kind,
      target: p.target ?? null,
      lower,
      upper,
      expectedText: p.expectedText ?? null,
      coaValue: null,
      measuredValue: null,
      observedText: null,
      matches: null,
      pass: null,
    };
  });
}

const within = (v: number, lower?: number | null, upper?: number | null) =>
  (lower === null || lower === undefined || v >= lower - 1e-9) && (upper === null || upper === undefined || v <= upper + 1e-9);

/** Works out pass/fail for a single result row. null = not yet answered. */
export function evaluateResult(r: InspectionResult): boolean | null {
  if (r.kind === "TEXT") return r.matches ?? null;
  if (r.kind === "NUMERIC") {
    // The form compares the COA value with the limits; a measured value, if entered, must pass too.
    const values = [r.coaValue, r.measuredValue].filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    if (!values.length) return null;
    return values.every((v) => within(v, r.lower, r.upper));
  }
  // RANGE (e.g. pH of a 1% solution): measured in our lab.
  const v = typeof r.measuredValue === "number" ? r.measuredValue : typeof r.coaValue === "number" ? r.coaValue : null;
  if (v === null || !Number.isFinite(v)) return null;
  return within(v, r.lower, r.upper);
}

type Evaluable = Pick<InspectionDoc, "type" | "delivery" | "packaging" | "results">;

/**
 * Overall outcome. PASS only when every check is answered and passes; FAIL when any answered
 * check fails; otherwise INCOMPLETE. `failures` lists what failed or is missing, in plain words.
 */
export function evaluateInspection(insp: Evaluable): { outcome: "PASS" | "FAIL" | "INCOMPLETE"; failures: string[]; missing: string[]; results: InspectionResult[] } {
  const failures: string[] = [];
  const missing: string[] = [];
  const check = (label: string, value: boolean | null | undefined, good: boolean) => {
    if (value === null || value === undefined) missing.push(label);
    else if (value !== good) failures.push(label);
  };

  if (insp.type === "INCOMING") {
    check("Delivery note matches", insp.delivery.deliveryNoteMatch, true);
    check("Product name matches", insp.delivery.productMatch, true);
    check("Supplier name matches", insp.delivery.supplierMatch, true);
    check("No tears, holes or leaks", insp.packaging.tearsHolesLeaks, false);
    check("No moisture damage", insp.packaging.moistureDamage, false);
    check("No contamination", insp.packaging.contamination, false);
    check("Photograph taken", insp.packaging.photoTaken, true);
  }

  const results = insp.results.map((r) => ({ ...r, pass: evaluateResult(r) }));
  for (const r of results) {
    const label =
      r.kind === "NUMERIC"
        ? `${r.name} within ${r.lower ?? "-"} to ${r.upper ?? "-"} ${r.unit}`.trim()
        : r.kind === "RANGE"
          ? `${r.name} within ${r.lower ?? "-"} to ${r.upper ?? "-"}`
          : `${r.name} matches "${r.expectedText ?? ""}"`;
    if (r.pass === null) missing.push(label);
    else if (!r.pass) failures.push(label);
  }

  const outcome = failures.length ? "FAIL" : missing.length ? "INCOMPLETE" : "PASS";
  return { outcome, failures, missing, results };
}

export type Decision = "RELEASED" | "REJECTED" | "ON_HOLD";

/**
 * Which decisions are allowed. Release needs a full PASS ("All must match to change Status"),
 * unless a QC manager releases under concession with a written reason.
 */
export function decisionAllowed(
  outcome: "PASS" | "FAIL" | "INCOMPLETE",
  decision: Decision,
  opts: { concession: boolean; canConcede: boolean; reason?: string | null },
): { ok: true } | { ok: false; code: string; message: string } {
  if (decision !== "RELEASED") return { ok: true };
  if (outcome === "PASS") return { ok: true };
  if (!opts.concession) {
    return {
      ok: false,
      code: outcome === "FAIL" ? "QC_FAILED" : "QC_INCOMPLETE",
      message:
        outcome === "FAIL"
          ? "All checks must pass before the material can be released. Reject it, put it on hold, or release under concession."
          : "Complete every check before releasing.",
    };
  }
  if (!opts.canConcede) return { ok: false, code: "FORBIDDEN", message: "Only a QC manager can release under concession" };
  if (!opts.reason || opts.reason.trim().length < 10) {
    return { ok: false, code: "CONCESSION_REASON", message: "Give a reason of at least 10 characters for the concession" };
  }
  if (outcome === "INCOMPLETE") return { ok: false, code: "QC_INCOMPLETE", message: "Complete every check before releasing, even under concession." };
  return { ok: true };
}
