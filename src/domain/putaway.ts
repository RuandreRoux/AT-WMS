/**
 * Where stock may go, and where it should go.
 *
 * Hard rules (blocked):
 *  - blocked or inactive locations;
 *  - tanks and filling points only through production;
 *  - REJECTED stock only into a REJECT location;
 *  - dangerous goods only where their group is allowed (acids, alkalis, oxidisers kept apart);
 *  - a location already holding its maximum number of LPNs;
 *  - unreleased stock outside quarantine, when the site enforces a quarantine zone.
 * Soft rules (warnings): unreleased stock outside quarantine when not enforced; released
 * stock left in quarantine.
 */
import type { ClientSession } from "mongodb";
import { col } from "@/db/collections";
import type { ItemDoc, LocationDoc, LocationType, LotDoc, SettingsDoc } from "@/db/types";
import type { Ctx } from "./context";

export interface PlaceCheck {
  ok: boolean;
  code?: string;
  message?: string;
  warnings: string[];
}

const DG_CHECKED: LocationType[] = ["STORAGE", "DG_BUND", "BULK", "FG", "QUARANTINE"];
const QUARANTINE_OK: LocationType[] = ["QUARANTINE", "RECEIVING", "REJECT", "RETENTION"];
const PRODUCTION_ONLY: LocationType[] = ["TANK", "FILLING"];

export function checkPlacement(
  loc: Pick<LocationDoc, "code" | "type" | "active" | "blocked" | "holdCount" | "dgGroupsAllowed" | "maxLpns">,
  item: Pick<ItemDoc, "dgGroup" | "name">,
  lot: Pick<LotDoc, "qcStatus">,
  occupancy: number,
  settings: Pick<SettingsDoc, "enforceQuarantineZone">,
  opts: { production?: boolean } = {},
): PlaceCheck {
  const warnings: string[] = [];
  const no = (code: string, message: string): PlaceCheck => ({ ok: false, code, message, warnings });
  if (!loc.active || loc.blocked || loc.holdCount > 0) return no("LOCATION_BLOCKED", `${loc.code} is blocked`);
  if (PRODUCTION_ONLY.includes(loc.type) && !opts.production) {
    return no("LOCATION_NOT_ALLOWED", `${loc.code} is a ${loc.type.toLowerCase()} location; stock goes in only through production`);
  }
  if (lot.qcStatus === "REJECTED" && loc.type !== "REJECT") {
    return no("REJECT_ZONE_ONLY", "Rejected stock must go to the reject cage");
  }
  if (item.dgGroup !== "GENERAL" && DG_CHECKED.includes(loc.type) && !loc.dgGroupsAllowed.includes(item.dgGroup)) {
    return no(
      "DG_SEGREGATION",
      `${item.name} is ${item.dgGroup.toLowerCase()}. ${loc.code} only takes ${loc.dgGroupsAllowed.length ? loc.dgGroupsAllowed.join(", ").toLowerCase() : "general goods"}.`,
    );
  }
  if (loc.maxLpns && occupancy >= loc.maxLpns) return no("LOCATION_FULL", `${loc.code} is full (${occupancy}/${loc.maxLpns})`);
  if (lot.qcStatus !== "RELEASED" && lot.qcStatus !== "REJECTED" && !QUARANTINE_OK.includes(loc.type)) {
    if (settings.enforceQuarantineZone) {
      return no("QUARANTINE_ZONE_ONLY", "This site keeps unreleased stock in the quarantine zone until QC releases it");
    }
    warnings.push("Unreleased stock is going outside the quarantine zone. The QC gate still blocks its use.");
  }
  if (lot.qcStatus === "RELEASED" && loc.type === "QUARANTINE") warnings.push("Released stock is going into quarantine.");
  return { ok: true, warnings };
}

/** Location types to try first for this stock. */
export function preferredTypes(item: Pick<ItemDoc, "type" | "dgGroup">, lot: Pick<LotDoc, "qcStatus">): LocationType[] {
  if (lot.qcStatus === "REJECTED") return ["REJECT"];
  if (lot.qcStatus !== "RELEASED") return ["QUARANTINE"];
  if (item.type === "FG") return ["FG"];
  if (item.dgGroup !== "GENERAL") return ["DG_BUND"];
  return ["STORAGE", "BULK"];
}

export async function occupancyOf(ctx: Ctx, locationIds: LocationDoc["_id"][], session?: ClientSession): Promise<Map<string, number>> {
  const rows = await col(ctx.db)
    .lpns.aggregate<{ _id: LocationDoc["_id"]; n: number }>(
      [
        { $match: { siteId: ctx.site._id, locationId: { $in: locationIds }, status: { $in: ["RECEIVED", "STORED", "STAGED"] } } },
        { $group: { _id: "$locationId", n: { $sum: 1 } } },
      ],
      { session },
    )
    .toArray();
  return new Map(rows.map((r) => [r._id.toHexString(), r.n]));
}

/** Up to `limit` valid locations, least full first, in walk order. */
export async function suggestLocations(
  ctx: Ctx,
  item: ItemDoc,
  lot: LotDoc,
  settings: SettingsDoc,
  opts: { session?: ClientSession; limit?: number } = {},
): Promise<LocationDoc[]> {
  const types = preferredTypes(item, lot);
  const locs = await col(ctx.db)
    .locations.find({ siteId: ctx.site._id, type: { $in: types }, active: true, blocked: false }, { session: opts.session })
    .sort({ sequence: 1 })
    .toArray();
  const occ = await occupancyOf(ctx, locs.map((l) => l._id), opts.session);
  const ok = locs
    .map((l) => ({ l, n: occ.get(l._id.toHexString()) ?? 0 }))
    .filter(({ l, n }) => checkPlacement(l, item, lot, n, settings).ok)
    .sort((a, b) => types.indexOf(a.l.type) - types.indexOf(b.l.type) || a.n - b.n || a.l.sequence - b.l.sequence);
  return ok.slice(0, opts.limit ?? 3).map((x) => x.l);
}
