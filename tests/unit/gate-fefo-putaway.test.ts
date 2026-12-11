import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import { fefoSelect, type Candidate } from "@/domain/allocation";
import { checkPlacement } from "@/domain/putaway";
import { evaluateGate, type GateInput } from "@/domain/qc-gate";

const site = new ObjectId();
const item = new ObjectId();
const now = new Date("2026-12-11T10:00:00Z");

function input(over: { lpn?: Partial<GateInput["lpn"]>; lot?: Partial<GateInput["lot"]>; location?: GateInput["location"] } = {}): GateInput {
  return {
    lpn: { siteId: site, status: "STORED", qty: 1000, allocatedQty: 0, holdCount: 0, itemId: item, code: "LPN-AUDB-00000001", ...over.lpn },
    lot: { qcStatus: "RELEASED", holdCount: 0, expiryDate: new Date("2027-06-01"), retestDate: null, code: "AUDB-R-261201-001", ...over.lot },
    location: over.location === undefined ? { blocked: false, holdCount: 0, code: "RM-A-01-1" } : over.location,
  };
}
const pick = { siteId: site, action: "PICK" as const, now };

describe("QC gate", () => {
  it("lets released stock through", () => {
    expect(evaluateGate(input(), pick)).toEqual({ ok: true });
  });
  it.each([
    ["QUARANTINE", "LOT_QUARANTINE"],
    ["REJECTED", "LOT_REJECTED"],
    ["ON_HOLD", "LOT_ON_HOLD"],
    ["EXPIRED", "LOT_EXPIRED"],
  ] as const)("blocks a %s lot with %s", (qcStatus, code) => {
    const r = evaluateGate(input({ lot: { qcStatus } }), pick);
    expect(r).toMatchObject({ ok: false, code });
  });
  it("blocks every use of quarantined stock: allocate, pick, consume, ship", () => {
    for (const [action, status] of [["ALLOCATE", "STORED"], ["PICK", "STORED"], ["CONSUME", "STAGED"], ["SHIP", "STAGED"]] as const) {
      const r = evaluateGate(input({ lot: { qcStatus: "QUARANTINE" }, lpn: { status } }), { siteId: site, action, now });
      expect(r).toMatchObject({ ok: false, code: "LOT_QUARANTINE" });
    }
  });
  it("blocks a lot with an active hold even if its status is RELEASED", () => {
    expect(evaluateGate(input({ lot: { holdCount: 1 } }), pick)).toMatchObject({ code: "LOT_ON_HOLD" });
  });
  it("blocks an LPN on hold", () => {
    expect(evaluateGate(input({ lpn: { holdCount: 1 } }), pick)).toMatchObject({ code: "LPN_ON_HOLD" });
  });
  it("blocks on the expiry date before the nightly job runs", () => {
    expect(evaluateGate(input({ lot: { expiryDate: new Date("2026-12-10") } }), pick)).toMatchObject({ code: "LOT_EXPIRED" });
  });
  it("blocks past the retest date", () => {
    expect(evaluateGate(input({ lot: { retestDate: new Date("2026-12-01") } }), pick)).toMatchObject({ code: "RETEST_DUE" });
  });
  it("blocks stock in a blocked location", () => {
    expect(evaluateGate(input({ location: { blocked: true, holdCount: 0, code: "RM-A-01-1" } }), pick)).toMatchObject({ code: "LOCATION_BLOCKED" });
  });
  it("blocks another site's stock", () => {
    expect(evaluateGate(input({ lpn: { siteId: new ObjectId() } }), pick)).toMatchObject({ code: "WRONG_SITE" });
  });
  it("blocks consumed, shipped or empty LPNs", () => {
    for (const status of ["CONSUMED", "SHIPPED", "EMPTY", "VOID"] as const) {
      expect(evaluateGate(input({ lpn: { status } }), pick)).toMatchObject({ code: "LPN_NOT_AVAILABLE" });
    }
  });
  it("blocks the wrong material for a production order", () => {
    expect(evaluateGate(input(), { ...pick, action: "PICK", expectedItemIds: [new ObjectId()] })).toMatchObject({ code: "WRONG_ITEM" });
  });
  it("blocks stock reserved for another order", () => {
    expect(evaluateGate(input({ lpn: { allocatedQty: 1000 } }), { ...pick, requiredQty: 100 })).toMatchObject({ code: "INSUFFICIENT_QTY" });
    expect(evaluateGate(input({ lpn: { allocatedQty: 1000 } }), { ...pick, requiredQty: 100, ownAllocation: 1000 })).toEqual({ ok: true });
  });
  it("checks QC before quantity, so the floor sees the real reason", () => {
    expect(evaluateGate(input({ lot: { qcStatus: "QUARANTINE" }, lpn: { allocatedQty: 1000 } }), { ...pick, requiredQty: 1 })).toMatchObject({ code: "LOT_QUARANTINE" });
  });
});

const cand = (code: string, lot: string, expiry: string | null, received: string, free: number): Candidate => ({
  lpnId: new ObjectId(),
  lpnCode: code,
  lotId: new ObjectId(),
  lotCode: lot,
  locationId: new ObjectId(),
  locationCode: "RM-A-01-1",
  free,
  qty: free,
  expiryDate: expiry ? new Date(expiry) : null,
  receivedAt: new Date(received),
});

describe("FEFO allocation", () => {
  it("takes the earliest expiry first, then the earliest receipt", () => {
    const r = fefoSelect(
      [
        cand("L3", "B", "2027-09-01", "2026-10-01", 500),
        cand("L1", "A", "2027-03-01", "2026-11-01", 500),
        cand("L4", "D", null, "2026-01-01", 500),
        cand("L2", "C", "2027-09-01", "2026-09-01", 500),
      ],
      1200,
    );
    expect(r.allocations.map((a) => [a.lpnCode, a.qty])).toEqual([
      ["L1", 500],
      ["L2", 500],
      ["L3", 200],
    ]);
    expect(r.short).toBe(0);
  });
  it("clears part-used LPNs of the same lot first", () => {
    const r = fefoSelect([cand("FULL", "A", "2027-01-01", "2026-11-01", 1000), cand("PART", "A", "2027-01-01", "2026-11-01", 150)], 300);
    expect(r.allocations.map((a) => a.lpnCode)).toEqual(["PART", "FULL"]);
  });
  it("reports a shortage", () => {
    const r = fefoSelect([cand("L1", "A", null, "2026-11-01", 100)], 250);
    expect(r.short).toBe(150);
  });
  it("skips LPNs with nothing free", () => {
    const r = fefoSelect([cand("L1", "A", "2026-12-20", "2026-11-01", 0), cand("L2", "B", "2027-12-20", "2026-11-01", 10)], 5);
    expect(r.allocations.map((a) => a.lpnCode)).toEqual(["L2"]);
  });
});

const loc = (over: Partial<Parameters<typeof checkPlacement>[0]> = {}) => ({
  code: "RM-A-01-1",
  type: "STORAGE" as const,
  active: true,
  blocked: false,
  holdCount: 0,
  dgGroupsAllowed: [] as ("ACID" | "OXIDISER")[],
  maxLpns: 1,
  ...over,
});
const released = { qcStatus: "RELEASED" as const };

describe("putaway rules", () => {
  it("keeps acids out of general racking and oxidisers out of the acid bund", () => {
    expect(checkPlacement(loc(), { dgGroup: "ACID", name: "Nitric Acid" }, released, 0, { enforceQuarantineZone: false })).toMatchObject({ ok: false, code: "DG_SEGREGATION" });
    expect(
      checkPlacement(loc({ type: "DG_BUND", dgGroupsAllowed: ["ACID"], maxLpns: 4 }), { dgGroup: "OXIDISER", name: "Calcium Nitrate" }, released, 0, { enforceQuarantineZone: false }),
    ).toMatchObject({ ok: false, code: "DG_SEGREGATION" });
    expect(
      checkPlacement(loc({ type: "DG_BUND", dgGroupsAllowed: ["ACID"], maxLpns: 4 }), { dgGroup: "ACID", name: "Nitric Acid" }, released, 0, { enforceQuarantineZone: false }).ok,
    ).toBe(true);
  });
  it("refuses a full location", () => {
    expect(checkPlacement(loc(), { dgGroup: "GENERAL", name: "Urea" }, released, 1, { enforceQuarantineZone: false })).toMatchObject({ code: "LOCATION_FULL" });
  });
  it("sends rejected stock only to the reject cage", () => {
    expect(checkPlacement(loc(), { dgGroup: "GENERAL", name: "Urea" }, { qcStatus: "REJECTED" }, 0, { enforceQuarantineZone: false })).toMatchObject({ code: "REJECT_ZONE_ONLY" });
    expect(checkPlacement(loc({ type: "REJECT", maxLpns: 20 }), { dgGroup: "GENERAL", name: "Urea" }, { qcStatus: "REJECTED" }, 0, { enforceQuarantineZone: false }).ok).toBe(true);
  });
  it("warns, or blocks when enforced, unreleased stock outside quarantine", () => {
    const warn = checkPlacement(loc(), { dgGroup: "GENERAL", name: "Urea" }, { qcStatus: "QUARANTINE" }, 0, { enforceQuarantineZone: false });
    expect(warn.ok).toBe(true);
    expect(warn.warnings[0]).toMatch(/quarantine/i);
    expect(checkPlacement(loc(), { dgGroup: "GENERAL", name: "Urea" }, { qcStatus: "QUARANTINE" }, 0, { enforceQuarantineZone: true })).toMatchObject({ code: "QUARANTINE_ZONE_ONLY" });
  });
  it("keeps stock out of tanks except through production", () => {
    expect(checkPlacement(loc({ type: "TANK", maxLpns: null }), { dgGroup: "GENERAL", name: "Urea" }, released, 0, { enforceQuarantineZone: false })).toMatchObject({ code: "LOCATION_NOT_ALLOWED" });
  });
});
