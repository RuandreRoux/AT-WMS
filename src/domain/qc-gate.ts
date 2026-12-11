/**
 * THE QC GATE.
 *
 * Every path that takes stock out of storage for use calls this: allocation, the pick scan,
 * consumption into a tank, and dispatch. If it says no, nothing moves. (Filling from a tank is
 * controlled by the production order: the batch must be verified by a supervisor, and the
 * finished goods it makes are quarantined until QC releases them.)
 * Moving quarantined stock between locations is allowed (it goes through inventory.move),
 * using it is not.
 */
import type { ClientSession, ObjectId } from "mongodb";
import { col } from "@/db/collections";
import type { LocationDoc, LotDoc, LpnDoc, LpnStatus } from "@/db/types";
import { audit, DomainError, type Ctx } from "./context";

export type GateAction = "ALLOCATE" | "PICK" | "CONSUME" | "SHIP";

export const BLOCK_CODES = [
  "WRONG_SITE",
  "LPN_NOT_AVAILABLE",
  "LOT_REJECTED",
  "LOT_QUARANTINE",
  "LOT_ON_HOLD",
  "LPN_ON_HOLD",
  "LOT_EXPIRED",
  "RETEST_DUE",
  "LOCATION_BLOCKED",
  "WRONG_ITEM",
  "INSUFFICIENT_QTY",
] as const;
export type BlockCode = (typeof BLOCK_CODES)[number];

export interface GateInput {
  lpn: Pick<LpnDoc, "siteId" | "status" | "qty" | "allocatedQty" | "holdCount" | "itemId" | "code">;
  lot: Pick<LotDoc, "qcStatus" | "holdCount" | "expiryDate" | "retestDate" | "code">;
  location?: Pick<LocationDoc, "blocked" | "holdCount" | "code"> | null;
}

export interface GateContext {
  siteId: ObjectId;
  action: GateAction;
  /** Items allowed for this use (e.g. the components of a production order). */
  expectedItemIds?: ObjectId[];
  requiredQty?: number;
  /** Qty already reserved on this LPN for the same order, which this use may consume. */
  ownAllocation?: number;
  now?: Date;
}

export type GateResult = { ok: true } | { ok: false; code: BlockCode; message: string };

const USABLE_STATUS: Record<GateAction, LpnStatus[]> = {
  ALLOCATE: ["STORED"],
  PICK: ["STORED", "RECEIVED"],
  CONSUME: ["STAGED", "STORED"],
  SHIP: ["STAGED"],
};

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Pure decision, unit-tested on its own. Checks run in order of what the person must fix first. */
export function evaluateGate(input: GateInput, ctx: GateContext): GateResult {
  const { lpn, lot, location } = input;
  const now = ctx.now ?? new Date();
  const block = (code: BlockCode, message: string): GateResult => ({ ok: false, code, message });

  if (!lpn.siteId.equals(ctx.siteId)) return block("WRONG_SITE", `${lpn.code} belongs to another site`);
  if (!USABLE_STATUS[ctx.action].includes(lpn.status) || lpn.qty <= 0) {
    return block("LPN_NOT_AVAILABLE", `${lpn.code} is ${lpn.status.toLowerCase().replace("_", " ")} and cannot be used`);
  }
  if (lot.qcStatus === "REJECTED") return block("LOT_REJECTED", `Batch ${lot.code} was REJECTED by QC. Do not use.`);
  if (lot.qcStatus === "QUARANTINE") {
    return block("LOT_QUARANTINE", `Batch ${lot.code} is in QUARANTINE: QC has not released it yet.`);
  }
  if (lot.qcStatus === "ON_HOLD" || lot.holdCount > 0) return block("LOT_ON_HOLD", `Batch ${lot.code} is ON HOLD by QC.`);
  if (lpn.holdCount > 0) return block("LPN_ON_HOLD", `${lpn.code} is ON HOLD.`);
  if (lot.qcStatus === "EXPIRED" || (lot.expiryDate && lot.expiryDate < startOfDay(now))) {
    return block("LOT_EXPIRED", `Batch ${lot.code} has EXPIRED.`);
  }
  if (lot.retestDate && lot.retestDate < startOfDay(now)) {
    return block("RETEST_DUE", `Batch ${lot.code} is past its retest date. QC must retest it first.`);
  }
  if (location && (location.blocked || location.holdCount > 0)) {
    return block("LOCATION_BLOCKED", `Location ${location.code} is blocked.`);
  }
  if (ctx.expectedItemIds && !ctx.expectedItemIds.some((id) => id.equals(lpn.itemId))) {
    return block("WRONG_ITEM", `${lpn.code} is not a material needed here.`);
  }
  if (ctx.requiredQty !== undefined) {
    const free = lpn.qty - lpn.allocatedQty + (ctx.ownAllocation ?? 0);
    if (free + 1e-9 < Math.min(ctx.requiredQty, lpn.qty) || free <= 0) {
      return block("INSUFFICIENT_QTY", `${lpn.code} has no free quantity (reserved for another order).`);
    }
  }
  return { ok: true };
}

export interface GateLoaded {
  lpn: LpnDoc;
  lot: LotDoc;
  location: LocationDoc | null;
}

/** Loads an LPN by code with its lot and location. */
export async function loadForGate(ctx: Ctx, lpnCode: string, session?: ClientSession): Promise<GateLoaded> {
  const c = col(ctx.db);
  const lpn = await c.lpns.findOne({ code: lpnCode.trim().toUpperCase() }, { session });
  if (!lpn) throw new DomainError("LPN_NOT_FOUND", `No LPN ${lpnCode}`, 404);
  const [lot, location] = await Promise.all([
    c.lots.findOne({ _id: lpn.lotId }, { session }),
    c.locations.findOne({ _id: lpn.locationId }, { session }),
  ]);
  if (!lot) throw new DomainError("LOT_NOT_FOUND", `Batch for ${lpn.code} is missing`, 500);
  return { lpn, lot, location };
}

/**
 * Throws a DomainError with the block code when the gate says no, and records the attempt
 * (SCAN_BLOCKED) so QC can see who tried to use what. The record is written outside any
 * transaction so it survives the rollback of the operation it blocked.
 */
export async function assertUsable(ctx: Ctx, loaded: GateLoaded, gate: Omit<GateContext, "siteId">): Promise<void> {
  const result = evaluateGate(loaded, { ...gate, siteId: ctx.site._id });
  if (result.ok) return;
  await audit(ctx, {
    action: "SCAN_BLOCKED",
    entityType: "LPN",
    entityId: loaded.lpn._id,
    entityCode: loaded.lpn.code,
    details: {
      code: result.code,
      message: result.message,
      action: gate.action,
      lotCode: loaded.lot.code,
      qcStatus: loaded.lot.qcStatus,
      itemCode: loaded.lpn.itemCode,
      itemName: loaded.lpn.itemName,
    },
  }).catch(() => {});
  throw new DomainError(result.code, result.message, 409, {
    lpnCode: loaded.lpn.code,
    lotCode: loaded.lot.code,
    qcStatus: loaded.lot.qcStatus,
    itemCode: loaded.lpn.itemCode,
    itemName: loaded.lpn.itemName,
  });
}
