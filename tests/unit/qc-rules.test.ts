import { describe, expect, it } from "vitest";
import type { InspectionDoc, InspectionResult } from "@/db/types";
import { decisionAllowed, evaluateInspection, evaluateResult, limitsFor, parseRange, resultsFromSpec } from "@/domain/qc-rules";

describe("spec limits (QC-INC form: spec value ± 20%)", () => {
  it("Calcium Chloride Ca 0.278 gives 0.2224 to 0.3336, as on the form", () => {
    expect(limitsFor(0.278, 20)).toEqual({ lower: 0.2224, upper: 0.3336 });
    expect(limitsFor(27.8, 20)).toEqual({ lower: 22.24, upper: 33.36 });
  });
  it("supports other tolerances", () => {
    expect(limitsFor(10, 5)).toEqual({ lower: 9.5, upper: 10.5 });
  });
});

describe("pH range parsing", () => {
  it.each([
    ["2.4 - 3.2", 2.4, 3.2],
    ["5.0–6.0", 5, 6], // en-dash, as typed in RAW_DETAILS
    ["10.5—11.5", 10.5, 11.5],
    ["6 to 8", 6, 8],
    ["9.0-7.0", 7, 9],
  ])("%s", (text, lower, upper) => {
    expect(parseRange(text)).toEqual({ lower, upper });
  });
  it("returns null for text", () => {
    expect(parseRange("Clear")).toBeNull();
    expect(parseRange("")).toBeNull();
  });
});

const ok = {
  delivery: { deliveryNoteMatch: true, productMatch: true, supplierMatch: true },
  packaging: { tearsHolesLeaks: false, moistureDamage: false, contamination: false, photoTaken: true },
};

function calciumChloride(): InspectionResult[] {
  return resultsFromSpec([
    { code: "Ca", name: "Calcium (Ca)", unit: "%", kind: "NUMERIC", target: 27.8, tolerancePct: 20 },
    { code: "PH_1PCT", name: "pH (1% solution)", unit: "pH", kind: "RANGE", lower: 7, upper: 9, expectedText: "7.0 - 9.0" },
    { code: "COLOUR_AS_RECEIVED", name: "Colour as received", unit: "", kind: "TEXT", expectedText: "White Flakes" },
  ]);
}

const insp = (patch: Partial<InspectionDoc>) =>
  ({ type: "INCOMING", ...ok, results: calciumChloride(), ...patch }) as Pick<InspectionDoc, "type" | "delivery" | "packaging" | "results">;

function answer(results: InspectionResult[], ca: number, ph: number, colour: boolean) {
  return results.map((r) =>
    r.code === "Ca" ? { ...r, coaValue: ca } : r.code === "PH_1PCT" ? { ...r, measuredValue: ph } : { ...r, matches: colour },
  );
}

describe("inspection outcome (All must match to change Status)", () => {
  it("is INCOMPLETE until every check is answered", () => {
    const e = evaluateInspection(insp({}));
    expect(e.outcome).toBe("INCOMPLETE");
    expect(e.missing.length).toBe(3);
  });
  it("passes when everything is in spec", () => {
    const e = evaluateInspection(insp({ results: answer(calciumChloride(), 27.5, 8.1, true) }));
    expect(e.outcome).toBe("PASS");
    expect(e.failures).toEqual([]);
  });
  it("fails a COA value outside spec ± 20%", () => {
    const e = evaluateInspection(insp({ results: answer(calciumChloride(), 21.9, 8.1, true) }));
    expect(e.outcome).toBe("FAIL");
    expect(e.failures[0]).toMatch(/Calcium/);
  });
  it("accepts values exactly on the limit", () => {
    expect(evaluateResult({ ...calciumChloride()[0], coaValue: 22.24 })).toBe(true);
    expect(evaluateResult({ ...calciumChloride()[0], coaValue: 33.36 })).toBe(true);
  });
  it("fails a pH outside range and a colour that does not match", () => {
    const e = evaluateInspection(insp({ results: answer(calciumChloride(), 27.8, 9.4, false) }));
    expect(e.failures).toHaveLength(2);
  });
  it("fails damaged packaging and a missing photograph", () => {
    const e = evaluateInspection(
      insp({ results: answer(calciumChloride(), 27.8, 8, true), packaging: { tearsHolesLeaks: true, moistureDamage: false, contamination: false, photoTaken: false } }),
    );
    expect(e.outcome).toBe("FAIL");
    expect(e.failures).toEqual(["No tears, holes or leaks", "Photograph taken"]);
  });
  it("fails when the delivery note does not match", () => {
    const e = evaluateInspection(insp({ results: answer(calciumChloride(), 27.8, 8, true), delivery: { ...ok.delivery, deliveryNoteMatch: false } }));
    expect(e.failures).toEqual(["Delivery note matches"]);
  });
  it("needs a measured value as well as the COA to pass, when one is entered", () => {
    const r = { ...calciumChloride()[0], coaValue: 27.8, measuredValue: 40 };
    expect(evaluateResult(r)).toBe(false);
  });
});

describe("release decisions", () => {
  it("allows release only on PASS", () => {
    expect(decisionAllowed("PASS", "RELEASED", { concession: false, canConcede: false }).ok).toBe(true);
    expect(decisionAllowed("FAIL", "RELEASED", { concession: false, canConcede: true })).toMatchObject({ ok: false, code: "QC_FAILED" });
    expect(decisionAllowed("INCOMPLETE", "RELEASED", { concession: false, canConcede: true })).toMatchObject({ ok: false, code: "QC_INCOMPLETE" });
  });
  it("always allows reject and hold", () => {
    expect(decisionAllowed("FAIL", "REJECTED", { concession: false, canConcede: false }).ok).toBe(true);
    expect(decisionAllowed("INCOMPLETE", "ON_HOLD", { concession: false, canConcede: false }).ok).toBe(true);
  });
  it("lets only a QC manager release a failed lot under concession, with a reason", () => {
    expect(decisionAllowed("FAIL", "RELEASED", { concession: true, canConcede: false })).toMatchObject({ code: "FORBIDDEN" });
    expect(decisionAllowed("FAIL", "RELEASED", { concession: true, canConcede: true, reason: "ok" })).toMatchObject({ code: "CONCESSION_REASON" });
    expect(decisionAllowed("FAIL", "RELEASED", { concession: true, canConcede: true, reason: "Customer approved deviation in writing" }).ok).toBe(true);
  });
  it("never releases an incomplete inspection, even under concession", () => {
    expect(decisionAllowed("INCOMPLETE", "RELEASED", { concession: true, canConcede: true, reason: "Customer approved deviation" })).toMatchObject({ code: "QC_INCOMPLETE" });
  });
});
