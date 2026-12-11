/**
 * Nightly housekeeping (Vercel cron, /api/cron/nightly):
 *  - lots past their expiry date are set to EXPIRED (the QC gate already refuses them on the day);
 *  - counts of retest-due lots, overdue purchase orders, retention samples due for disposal and
 *    stale open tasks are recorded for the dashboard and audit log.
 * Safe to run more than once a day.
 */
import type { Db } from "mongodb";
import { withTransaction } from "@/db/client";
import { col } from "@/db/collections";
import { audit } from "./context";
import { OPEN_PO_STATUSES } from "./purchase-orders";
import { setLotStatus } from "./qc";
import { systemCtx } from "./system";

export interface HousekeepingSiteReport {
  site: string;
  expiredLots: string[];
  retestDue: number;
  overduePos: number;
  samplesDueForDisposal: number;
  staleTasks: number;
}

export async function runHousekeeping(db: Db, now = new Date()): Promise<HousekeepingSiteReport[]> {
  const c = col(db);
  const out: HousekeepingSiteReport[] = [];
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (const site of await c.sites.find({ active: true }).toArray()) {
    const ctx = systemCtx(db, site);
    const report: HousekeepingSiteReport = { site: site.code, expiredLots: [], retestDue: 0, overduePos: 0, samplesDueForDisposal: 0, staleTasks: 0 };

    const expiring = await c.lots
      .find({ siteId: site._id, qcStatus: { $in: ["RELEASED", "QUARANTINE", "ON_HOLD"] }, expiryDate: { $lt: startOfToday } })
      .toArray();
    for (const lot of expiring) {
      const live = await c.lpns.countDocuments({ lotId: lot._id, status: { $nin: ["CONSUMED", "SHIPPED", "EMPTY", "VOID"] } });
      await withTransaction(db, async (session) => {
        const fresh = await c.lots.findOne({ _id: lot._id }, { session });
        if (!fresh || fresh.qcStatus === "EXPIRED" || fresh.qcStatus === "REJECTED") return;
        await setLotStatus(ctx, fresh, "EXPIRED", "Expiry date passed (nightly check)", session);
      });
      if (live) report.expiredLots.push(lot.code);
    }

    report.retestDue = await c.lots.countDocuments({ siteId: site._id, qcStatus: "RELEASED", retestDate: { $lte: now } });
    report.overduePos = await c.purchaseOrders.countDocuments({ siteId: site._id, status: { $in: OPEN_PO_STATUSES }, eta: { $lt: startOfToday } });
    report.samplesDueForDisposal = await c.samples.countDocuments({ siteId: site._id, type: "RETENTION", disposedAt: null, retainUntil: { $lte: now } });
    report.staleTasks = await c.tasks.countDocuments({ siteId: site._id, status: { $in: ["OPEN", "IN_PROGRESS"] }, createdAt: { $lt: new Date(now.getTime() - 3 * 86_400_000) } });

    await audit(ctx, { action: "HOUSEKEEPING", entityType: "SITE", entityId: site._id, entityCode: site.code, details: { ...report } });
    out.push(report);
  }
  return out;
}
