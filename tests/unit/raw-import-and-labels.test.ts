import { describe, expect, it } from "vitest";
import { lpnLabel, toZpl } from "@/domain/labels";
import { parseRawDetails } from "@/domain/raw-import";

const header = [null, "ItemDescription", "System Code", "UOM", "SG", "pH @1%", "Colour_AsReceived", "Colour 1% mix", "N", "Ca", "Zn"];

describe("RAW_DETAILS import", () => {
  it("reads nutrients as % targets with ±20% and pH ranges with en-dashes", () => {
    const { items } = parseRawDetails([
      [],
      header,
      [null, "Calcium Chloride 77% Flakes", "D_CCF", "kg", 1, "7.0 - 9.0", "White Flakes", "Clear, Colourless", null, 0.278, 0],
      [null, "Ammonium Sulphate Crystals", "D_AMSWS", "kg", 1, "5.0–6.0", "White", "Clear", 0.21000000000000002, 0, 0],
    ]);
    expect(items).toHaveLength(2);
    expect(items[0].spec.find((p) => p.code === "Ca")).toMatchObject({ target: 27.8, tolerancePct: 20 });
    expect(items[0].spec.find((p) => p.code === "Zn")).toBeUndefined();
    expect(items[1].spec.find((p) => p.code === "N")?.target).toBe(21);
    expect(items[1].spec.find((p) => p.code === "PH_1PCT")).toMatchObject({ lower: 5, upper: 6 });
  });
  it("flags bad system codes instead of dropping the row", () => {
    const { items } = parseRawDetails([
      header,
      [null, "Di-Potassium Phosphate", null, "kg", 1, "8 - 9", "White", "Clear"],
      [null, "Jam Setting Mix", 385, "kg", 1, null, "White", null],
      [null, "Zinc Sulfate Heptahydrate Powder", "Zinc Sulphate Heptahydrate Powder in Kg", "kg", 1, null, "White", null],
      [null, "Additive N", "AUS_ADDN (SPH)", "L", 1.04, null, "Brown", null],
    ]);
    expect(items.map((i) => i.code)).toEqual(["TMP_DPP", "385", "TMP_ZSHP", "AUS_ADDN"]);
    expect(items.every((i) => i.dataFlags.length === 1)).toBe(true);
  });
  it("reports a sheet without the header", () => {
    expect(parseRawDetails([["foo"]]).problems[0]).toMatch(/ItemDescription/);
  });
});

describe("labels", () => {
  it("marks unreleased stock DO NOT USE and renders ZPL", () => {
    const m = lpnLabel(
      { code: "LPN-AUDB-00000001", qty: 1000, uom: "kg", qcStatus: "QUARANTINE", containerCode: "BAG25KG", units: 40 } as never,
      { code: "AUDB-R-261211-001", supplierBatch: "SB-1", supplierName: "Supplier", receivedAt: new Date("2026-12-11"), expiryDate: new Date("2028-12-11"), poNumber: "PO1" } as never,
      { code: "D_CCF", name: "Calcium Chloride 77% Flakes", type: "RAW", dgGroup: "GENERAL", dgClass: null } as never,
      "Dimbulah",
    );
    expect(m.banner?.text).toBe("QUARANTINE: DO NOT USE");
    const zpl = toZpl(m);
    expect(zpl.startsWith("^XA")).toBe(true);
    expect(zpl).toContain("^FDLPN-AUDB-00000001^FS");
    expect(zpl.trim().endsWith("^XZ")).toBe(true);
  });
});
