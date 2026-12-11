import type { ClientSession, Db } from "mongodb";
import { col } from "./collections";

/**
 * Atomic sequence numbers. One counter document per (kind, site, period). Reserving a
 * number inside a transaction means an aborted transaction gives the number back.
 */
export async function nextSeq(db: Db, key: string, session?: ClientSession, by = 1): Promise<number> {
  const res = await col(db).counters.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: by } },
    { upsert: true, returnDocument: "after", session },
  );
  return res!.seq;
}

const pad = (n: number, width: number) => String(n).padStart(width, "0");

export function yymmdd(d: Date, timeZone = "UTC"): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, year: "2-digit", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}${get("month")}${get("day")}`;
}

/** Number formats. `short` is the site's short code (AUDB), `code` its full code (AU-DB). */
export const formats = {
  lpn: (short: string, n: number) => `LPN-${short}-${pad(n, 8)}`,
  grn: (short: string, n: number) => `GRN-${short}-${pad(n, 6)}`,
  /** Internal AT batch: R = raw/packaging received, B = blended bulk / production batch. */
  lot: (short: string, kind: "R" | "B", day: string, n: number) => `${short}-${kind}-${day}-${pad(n, 3)}`,
  inspection: (short: string, n: number) => `QCI-${short}-${pad(n, 6)}`,
  /** Sampling logbook ID, as on the QC-INC form: INC_AU_DB_0001. */
  sample: (siteCode: string, stage: "INC" | "PRD" | "FG", n: number) => `${stage}_${siteCode.replace("-", "_")}_${pad(n, 4)}`,
  mo: (short: string, n: number) => `MO-${short}-${pad(n, 6)}`,
  so: (short: string, n: number) => `SO-${short}-${pad(n, 6)}`,
  shipment: (short: string, n: number) => `SHP-${short}-${pad(n, 6)}`,
  task: (short: string, n: number) => `T-${short}-${pad(n, 7)}`,
  count: (short: string, n: number) => `CC-${short}-${pad(n, 5)}`,
  inbound: (short: string, n: number) => `ISH-${short}-${pad(n, 5)}`,
};

export const counterKeys = {
  lpn: (short: string) => `LPN:${short}`,
  grn: (short: string) => `GRN:${short}`,
  lot: (short: string, kind: string, day: string) => `LOT:${short}:${kind}:${day}`,
  inspection: (short: string) => `QCI:${short}`,
  sample: (short: string, stage: string) => `SAMPLE:${short}:${stage}`,
  mo: (short: string) => `MO:${short}`,
  so: (short: string) => `SO:${short}`,
  shipment: (short: string) => `SHP:${short}`,
  task: (short: string) => `TASK:${short}`,
  count: (short: string) => `CC:${short}`,
  inbound: (short: string) => `ISH:${short}`,
};
