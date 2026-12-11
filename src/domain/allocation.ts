/**
 * FEFO allocation: first expiry, first out. Only RELEASED lots with no holds, in unblocked
 * pickable locations, are ever offered. Within a lot, part-used LPNs go first so partial
 * pallets are cleared before full ones are broken.
 */
import type { ClientSession, ObjectId } from "mongodb";
import { col } from "@/db/collections";
import type { LocationType } from "@/db/types";
import { round3, type Ctx } from "./context";
import { evaluateGate } from "./qc-gate";

export interface Candidate {
  lpnId: ObjectId;
  lpnCode: string;
  lotId: ObjectId;
  lotCode: string;
  locationId: ObjectId;
  locationCode: string;
  free: number;
  qty: number;
  expiryDate: Date | null;
  receivedAt: Date;
}

export interface Allocation {
  lpnId: ObjectId;
  lpnCode: string;
  lotId: ObjectId;
  lotCode: string;
  locationId: ObjectId;
  locationCode: string;
  qty: number;
}

/** Orders candidates FEFO and takes what is needed. Pure; unit-tested. */
export function fefoSelect(candidates: Candidate[], needed: number): { allocations: Allocation[]; short: number } {
  const sorted = [...candidates]
    .filter((c) => c.free > 0)
    .sort((a, b) => {
      const ea = a.expiryDate ? a.expiryDate.getTime() : Number.POSITIVE_INFINITY;
      const eb = b.expiryDate ? b.expiryDate.getTime() : Number.POSITIVE_INFINITY;
      if (ea !== eb) return ea - eb;
      if (a.receivedAt.getTime() !== b.receivedAt.getTime()) return a.receivedAt.getTime() - b.receivedAt.getTime();
      if (a.lotCode !== b.lotCode) return a.lotCode < b.lotCode ? -1 : 1;
      // Same lot: part-used LPNs first, then by code for a stable order.
      if (a.free !== b.free) return a.free - b.free;
      return a.lpnCode < b.lpnCode ? -1 : 1;
    });
  const allocations: Allocation[] = [];
  let remaining = round3(needed);
  for (const c of sorted) {
    if (remaining <= 0) break;
    const take = round3(Math.min(c.free, remaining));
    allocations.push({
      lpnId: c.lpnId,
      lpnCode: c.lpnCode,
      lotId: c.lotId,
      lotCode: c.lotCode,
      locationId: c.locationId,
      locationCode: c.locationCode,
      qty: take,
    });
    remaining = round3(remaining - take);
  }
  return { allocations, short: Math.max(0, remaining) };
}

const PICK_FROM: LocationType[] = ["STORAGE", "DG_BUND", "BULK", "FG", "QUARANTINE", "RECEIVING"];

/** Usable stock of an item at the current site, ready for fefoSelect. */
export async function candidatesFor(
  ctx: Ctx,
  itemId: ObjectId,
  opts: { session?: ClientSession; locationTypes?: LocationType[] } = {},
): Promise<Candidate[]> {
  const c = col(ctx.db);
  const lpns = await c.lpns
    .find(
      { siteId: ctx.site._id, itemId, status: "STORED", qcStatus: "RELEASED", holdCount: 0, qty: { $gt: 0 } },
      { session: opts.session },
    )
    .toArray();
  if (!lpns.length) return [];
  const [lots, locations] = await Promise.all([
    c.lots.find({ _id: { $in: lpns.map((l) => l.lotId) } }, { session: opts.session }).toArray(),
    c.locations.find({ _id: { $in: lpns.map((l) => l.locationId) } }, { session: opts.session }).toArray(),
  ]);
  const lotById = new Map(lots.map((l) => [l._id.toHexString(), l]));
  const locById = new Map(locations.map((l) => [l._id.toHexString(), l]));
  const types = opts.locationTypes ?? PICK_FROM;
  const now = new Date();
  const out: Candidate[] = [];
  for (const lpn of lpns) {
    const lot = lotById.get(lpn.lotId.toHexString());
    const loc = locById.get(lpn.locationId.toHexString());
    if (!lot || !loc || !loc.pickable || !types.includes(loc.type)) continue;
    // Same rules as the scan: anything the gate would refuse is never allocated.
    if (!evaluateGate({ lpn, lot, location: loc }, { siteId: ctx.site._id, action: "ALLOCATE", now }).ok) continue;
    out.push({
      lpnId: lpn._id,
      lpnCode: lpn.code,
      lotId: lot._id,
      lotCode: lot.code,
      locationId: loc._id,
      locationCode: loc.code,
      free: round3(lpn.qty - lpn.allocatedQty),
      qty: lpn.qty,
      expiryDate: lot.expiryDate ?? null,
      receivedAt: lot.receivedAt,
    });
  }
  return out;
}
