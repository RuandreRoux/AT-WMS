import { col } from "@/db/collections";
import { siteSettings } from "@/domain/context";
import { lpnByCode } from "@/domain/inventory";
import { suggestLocations } from "@/domain/putaway";
import { route } from "@/lib/api";

/** Directed putaway: where this LPN may go (QC status, DG segregation, capacity). */
export const GET = route<{ code: string }>(async ({ ctx }, _req, { code }) => {
  const lpn = await lpnByCode(ctx, decodeURIComponent(code));
  const c = col(ctx.db);
  const [item, lot, settings] = await Promise.all([c.items.findOne({ _id: lpn.itemId }), c.lots.findOne({ _id: lpn.lotId }), siteSettings(ctx)]);
  if (!item || !lot) return { suggestions: [] };
  const locs = await suggestLocations(ctx, item, lot, settings, { limit: 5 });
  return { suggestions: locs.map((l) => ({ code: l.code, name: l.name, type: l.type })) };
}, { perm: ["putaway", "move"] });
