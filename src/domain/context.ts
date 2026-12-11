import type { ClientSession, Db, ObjectId } from "mongodb";
import { col } from "@/db/collections";
import type { AuditDoc, InventoryTxnDoc, SettingsDoc, SiteDoc, Stamp, UserDoc } from "@/db/types";
import { can, type Permission } from "@/lib/auth/permissions";

/** Everything a domain operation needs to know about who is acting, and where. */
export interface Ctx {
  db: Db;
  user: UserDoc;
  site: SiteDoc;
  ip?: string | null;
}

/**
 * A business-rule failure. `code` is stable and machine-readable (scanners and tests use it);
 * `message` is written for the person on the floor.
 */
export class DomainError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
    public details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export const notFound = (what: string) => new DomainError("NOT_FOUND", `${what} not found`, 404);

export function requirePerm(ctx: Ctx, permission: Permission): void {
  if (!can(ctx.user.role, permission)) {
    throw new DomainError("FORBIDDEN", "You do not have permission to do this", 403, { permission });
  }
}

export const stamp = (ctx: Ctx, at = new Date()): Stamp => ({ userId: ctx.user._id, name: ctx.user.name, at });

/** Quantities are kept to 3 decimals (grams / millilitres) in the item's base unit. */
export const round3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;

export async function audit(
  ctx: Ctx,
  entry: Omit<AuditDoc, "_id" | "userId" | "userName" | "at" | "siteId" | "ip"> & { siteId?: ObjectId | null },
  session?: ClientSession,
): Promise<void> {
  await col(ctx.db).audit.insertOne(
    {
      siteId: entry.siteId === undefined ? ctx.site._id : entry.siteId,
      userId: ctx.user._id,
      userName: ctx.user.name,
      ip: ctx.ip ?? null,
      at: new Date(),
      ...entry,
    } as AuditDoc,
    { session },
  );
}

/** Appends rows to the inventory ledger. The ledger is never updated or deleted. */
export async function ledger(
  ctx: Ctx,
  rows: Omit<InventoryTxnDoc, "_id" | "siteId" | "userId" | "userName" | "at">[],
  session?: ClientSession,
): Promise<void> {
  if (!rows.length) return;
  const at = new Date();
  await col(ctx.db).txns.insertMany(
    rows.map((r) => ({ ...r, siteId: ctx.site._id, userId: ctx.user._id, userName: ctx.user.name, at }) as InventoryTxnDoc),
    { session },
  );
}

export const DEFAULT_SETTINGS: Omit<SettingsDoc, "_id" | "siteId" | "updatedAt"> = {
  overReceiptTolerancePct: 5,
  separateReleaser: false,
  enforceQuarantineZone: false,
  allowLotSubstitution: true,
  adjustmentApprovalPct: 5,
  retentionYears: 2,
  expiryWarningDays: 60,
  consumeTolerancePct: 2,
};

export async function siteSettings(ctx: Ctx, session?: ClientSession): Promise<SettingsDoc> {
  const doc = await col(ctx.db).settings.findOne({ siteId: ctx.site._id }, { session });
  return doc ?? ({ _id: ctx.site._id, siteId: ctx.site._id, updatedAt: new Date(), ...DEFAULT_SETTINGS } as SettingsDoc);
}

/** Escapes text for use inside a MongoDB $regex. */
export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
