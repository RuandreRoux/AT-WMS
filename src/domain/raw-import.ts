/**
 * Import of the RAW_DETAILS sheet (QC-INC workbook): one row per raw material with its system
 * code, UOM, SG, pH at 1%, colours, and nutrient fractions (0.278 = 27.8%).
 *
 * New items are created with an APPROVED spec v1. For items that already exist, a changed spec
 * is added as a DRAFT version for the QC manager to approve; item master fields are never
 * overwritten by an import.
 */
import { ObjectId } from "mongodb";
import { col } from "@/db/collections";
import type { ItemDoc, SpecParameter, Uom } from "@/db/types";
import { audit, requirePerm, type Ctx } from "./context";
import { parseRange } from "./qc-rules";

type Cell = string | number | boolean | Date | null | undefined;

export const NUTRIENTS: Record<string, string> = {
  N: "Nitrogen (N)",
  P: "Phosphorus (P)",
  P2O5: "Phosphate (P2O5)",
  K: "Potassium (K)",
  K2O: "Potash (K2O)",
  Ca: "Calcium (Ca)",
  Mg: "Magnesium (Mg)",
  S: "Sulphur (S)",
  Zn: "Zinc (Zn)",
  Mn: "Manganese (Mn)",
  Cu: "Copper (Cu)",
  Fe: "Iron (Fe)",
  B: "Boron (B)",
  Mo: "Molybdenum (Mo)",
  Si: "Silicon (Si)",
  Cl: "Chloride (Cl)",
  Ni: "Nickel (Ni)",
  Se: "Selenium (Se)",
  FA: "Fulvic acid (FA)",
  HA: "Humic acid (HA)",
};

export interface ParsedRaw {
  row: number;
  code: string;
  name: string;
  baseUom: Uom;
  specificGravity: number;
  dataFlags: string[];
  spec: SpecParameter[];
}

const text = (v: Cell) => (v === null || v === undefined ? "" : String(v).trim());

function tempCode(name: string): string {
  const initials = name
    .replace(/[^A-Za-z ]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase())
    .join("")
    .slice(0, 6);
  return `TMP_${initials || "ITEM"}`;
}

/** Turns the sheet's rows (header row anywhere near the top) into items with specs. */
export function parseRawDetails(rows: Cell[][]): { items: ParsedRaw[]; problems: string[] } {
  const problems: string[] = [];
  const headerIdx = rows.findIndex((r) => r.some((c) => text(c) === "ItemDescription"));
  if (headerIdx < 0) return { items: [], problems: ['No header row with "ItemDescription" found. Is this the RAW_DETAILS sheet?'] };
  const header = rows[headerIdx].map(text);
  const at = (name: string) => header.indexOf(name);
  const iName = at("ItemDescription");
  const iCode = at("System Code");
  const iUom = at("UOM");
  const iSg = at("SG");
  const iPh = at("pH @1%");
  const iCol = at("Colour_AsReceived");
  const iCol1 = at("Colour 1% mix");
  const items: ParsedRaw[] = [];
  const seen = new Set<string>();

  rows.slice(headerIdx + 1).forEach((r, k) => {
    const rowNo = headerIdx + k + 2; // 1-based sheet row
    const name = text(r[iName]);
    if (!name) return;
    const flags: string[] = [];
    let code = text(r[iCode]);
    if (!code) {
      code = tempCode(name);
      flags.push("Missing system code in RAW_DETAILS: temporary code assigned");
    } else if (/\s/.test(code) && / in (kg|l)\b/i.test(code)) {
      flags.push(`System code in RAW_DETAILS is a description ("${code}"): temporary code assigned`);
      code = tempCode(name);
    } else if (/\s/.test(code)) {
      flags.push(`System code "${code}" contains a space`);
      code = code.split(/\s+/)[0];
    } else if (/^\d{1,4}$/.test(code)) {
      flags.push(`System code "${code}" looks incomplete`);
    }
    code = code.toUpperCase() === code ? code : code.replace(/\s+/g, "_");
    let unique = code;
    for (let n = 2; seen.has(unique); n++) unique = `${code}_${n}`;
    if (unique !== code) flags.push(`Duplicate system code "${code}" in the sheet`);
    seen.add(unique);

    const uomText = text(r[iUom]).toLowerCase();
    const baseUom: Uom = uomText === "l" ? "L" : uomText === "kg" ? "kg" : "kg";
    if (uomText !== "l" && uomText !== "kg") flags.push(`UOM "${text(r[iUom])}" not recognised: kg assumed`);
    const sgRaw = Number(r[iSg]);
    const specificGravity = Number.isFinite(sgRaw) && sgRaw > 0 ? sgRaw : 1;
    if (!(Number.isFinite(sgRaw) && sgRaw > 0)) flags.push("SG missing: 1 assumed");

    const spec: SpecParameter[] = [];
    for (const [key, label] of Object.entries(NUTRIENTS)) {
      const idx = at(key);
      if (idx < 0) continue;
      const v = Number(r[idx]);
      if (!Number.isFinite(v) || v <= 0) continue;
      spec.push({ code: key, name: label, unit: "%", kind: "NUMERIC", target: Math.round(v * 100 * 10000) / 10000, tolerancePct: 20 });
    }
    const ph = text(r[iPh]);
    if (ph) {
      const range = parseRange(ph);
      if (!range) flags.push(`pH "${ph}" is not a range`);
      spec.push({ code: "PH_1PCT", name: "pH (1% solution)", unit: "pH", kind: "RANGE", lower: range?.lower ?? null, upper: range?.upper ?? null, expectedText: ph });
    }
    const c1 = text(r[iCol]);
    if (c1) spec.push({ code: "COLOUR_AS_RECEIVED", name: "Colour as received", unit: "", kind: "TEXT", expectedText: c1 });
    const c2 = text(r[iCol1]);
    if (c2) spec.push({ code: "COLOUR_1PCT", name: "Colour (1% solution)", unit: "", kind: "TEXT", expectedText: c2 });
    if (!spec.length) problems.push(`Row ${rowNo} (${name}): no spec values`);
    items.push({ row: rowNo, code: unique, name, baseUom, specificGravity, dataFlags: flags, spec });
  });
  return { items, problems };
}

const specKey = (params: SpecParameter[]) =>
  JSON.stringify(
    params
      .map((p) => [p.code, p.kind, p.target ?? null, p.tolerancePct ?? null, p.lower ?? null, p.upper ?? null, (p.expectedText ?? "").toLowerCase()])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  );

export interface ImportReport {
  created: string[];
  newSpecDrafts: string[];
  unchanged: number;
  flagged: { code: string; flags: string[] }[];
  problems: string[];
}

export async function importRawDetails(ctx: Ctx, rows: Cell[][]): Promise<ImportReport> {
  requirePerm(ctx, "spec.manage");
  const { items, problems } = parseRawDetails(rows);
  const c = col(ctx.db);
  const now = new Date();
  const report: ImportReport = { created: [], newSpecDrafts: [], unchanged: 0, flagged: [], problems };
  for (const p of items) {
    if (p.dataFlags.length) report.flagged.push({ code: p.code, flags: p.dataFlags });
    const existing = await c.items.findOne({ code: p.code });
    if (!existing) {
      const item: ItemDoc = {
        _id: new ObjectId(),
        code: p.code,
        name: p.name,
        type: "RAW",
        baseUom: p.baseUom,
        specificGravity: p.specificGravity,
        financialCode: p.code.startsWith("TMP_") ? null : p.code,
        qcRequired: true,
        shelfLifeDays: 730,
        retestDays: null,
        dgGroup: "GENERAL",
        dgClass: null,
        unNumber: null,
        packingGroup: null,
        storageNotes: null,
        reorderPoint: null,
        defaultContainerTypeId: null,
        dataFlags: [...p.dataFlags, "New from import: set the dangerous-goods group from the SDS"],
        active: true,
        createdAt: now,
        updatedAt: now,
      };
      await c.items.insertOne(item);
      await c.qcSpecs.insertOne({
        _id: new ObjectId(),
        itemId: item._id,
        itemCode: item.code,
        version: 1,
        status: "APPROVED",
        defaultTolerancePct: 20,
        parameters: p.spec,
        effectiveFrom: now,
        approvedBy: null,
        notes: `Imported from RAW_DETAILS row ${p.row}`,
        createdAt: now,
        updatedAt: now,
      });
      report.created.push(p.code);
      continue;
    }
    const latest = await c.qcSpecs.findOne({ itemId: existing._id }, { sort: { version: -1 } });
    if (latest && specKey(latest.parameters) === specKey(p.spec)) {
      report.unchanged++;
      continue;
    }
    if (latest?.status === "DRAFT") {
      await c.qcSpecs.updateOne({ _id: latest._id }, { $set: { parameters: p.spec, updatedAt: now, notes: `Updated from RAW_DETAILS row ${p.row}` } });
    } else {
      await c.qcSpecs.insertOne({
        _id: new ObjectId(),
        itemId: existing._id,
        itemCode: existing.code,
        version: (latest?.version ?? 0) + 1,
        status: latest ? "DRAFT" : "APPROVED",
        defaultTolerancePct: latest?.defaultTolerancePct ?? 20,
        parameters: p.spec,
        effectiveFrom: now,
        approvedBy: null,
        notes: `Imported from RAW_DETAILS row ${p.row}`,
        createdAt: now,
        updatedAt: now,
      });
    }
    report.newSpecDrafts.push(p.code);
  }
  await audit(ctx, {
    siteId: null,
    action: "RAW_DETAILS_IMPORTED",
    entityType: "ITEM",
    details: { created: report.created.length, newSpecDrafts: report.newSpecDrafts.length, unchanged: report.unchanged, problems: problems.length },
  });
  return report;
}
