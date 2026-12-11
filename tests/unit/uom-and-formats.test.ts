import { describe, expect, it } from "vitest";
import { formats, yymmdd } from "@/db/counters";
import { convert, formatQty } from "@/domain/uom";

describe("unit conversion", () => {
  it("converts litres to kg and back with specific gravity", () => {
    expect(convert(1000, "L", "kg", 1.4)).toBe(1400); // nitric acid 55%
    expect(convert(1400, "kg", "L", 1.4)).toBe(1000);
    expect(convert(20, "L", "kg", 1.4619)).toBe(29.238);
  });
  it("keeps 3 decimals", () => {
    expect(convert(1, "kg", "L", 3)).toBe(0.333);
  });
  it("is a no-op for the same unit", () => {
    expect(convert(12.3456, "kg", "kg", 1)).toBe(12.346);
  });
  it("refuses EA conversions and bad SG", () => {
    expect(() => convert(1, "EA", "kg", 1)).toThrow();
    expect(() => convert(1, "L", "kg", 0)).toThrow();
  });
  it("formats quantities", () => {
    expect(formatQty(1234.5, "kg")).toBe("1,234.5 kg");
    expect(formatQty(3, "EA")).toBe("3 EA");
  });
});

describe("number formats", () => {
  it("matches the agreed formats", () => {
    expect(formats.lpn("AUDB", 1234)).toBe("LPN-AUDB-00001234");
    expect(formats.grn("AUDB", 1)).toBe("GRN-AUDB-000001");
    expect(formats.lot("AUDB", "R", "261211", 1)).toBe("AUDB-R-261211-001");
    expect(formats.inspection("AUDB", 7)).toBe("QCI-AUDB-000007");
    expect(formats.sample("AU-DB", "INC", 1)).toBe("INC_AU_DB_0001"); // as in the sampling logbook
    expect(formats.mo("AUDB", 1)).toBe("MO-AUDB-000001");
    expect(formats.task("AUDB", 1)).toBe("T-AUDB-0000001");
  });
  it("uses the site's local date for batch numbers", () => {
    // 2026-12-11 22:30 UTC is already the 12th in Queensland (UTC+10).
    const d = new Date("2026-12-11T22:30:00Z");
    expect(yymmdd(d, "UTC")).toBe("261211");
    expect(yymmdd(d, "Australia/Brisbane")).toBe("261212");
  });
});
