import { getDb } from "@/db/client";
import { runHousekeeping } from "@/domain/housekeeping";
import { errorResponse, fail, json } from "@/lib/api";
import { bearerMatches } from "@/lib/secret";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Vercel Cron, nightly: expire lots past their expiry date, count lots due for retest, flag
 * overdue POs, list retention samples due for disposal, and tidy stale tasks.
 */
export async function GET(req: Request) {
  if (!bearerMatches(req, process.env.CRON_SECRET)) return fail(401, "Unauthorized", "UNAUTHORIZED");
  try {
    const sites = await runHousekeeping(await getDb());
    console.log("nightly housekeeping", JSON.stringify(sites));
    return json({ ok: true, at: new Date().toISOString(), sites });
  } catch (err) {
    return errorResponse(err);
  }
}
