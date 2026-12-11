import { col } from "@/db/collections";
import { pageCtxWith } from "@/lib/page";
import { CountFlow, type CountView } from "./CountFlow";

export const dynamic = "force-dynamic";

export default async function CountScreen() {
  const ctx = await pageCtxWith("count");
  const counts = await col(ctx.db).cycleCounts.find({ siteId: ctx.site._id, status: "OPEN" }).sort({ createdAt: -1 }).limit(20).toArray();
  const view: CountView[] = counts.map((c) => {
    const byLoc = new Map<string, boolean>();
    for (const l of c.lines) byLoc.set(l.locationCode, (byLoc.get(l.locationCode) ?? false) || l.countedQty != null || l.found === false);
    return { id: c._id.toHexString(), code: c.code, blind: c.blind, locations: [...byLoc].map(([code, done]) => ({ code, done })) };
  });
  return <CountFlow counts={view} />;
}
