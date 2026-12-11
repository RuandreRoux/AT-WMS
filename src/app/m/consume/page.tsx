import { col } from "@/db/collections";
import { pageCtxWith } from "@/lib/page";
import { ConsumeFlow, type MoView } from "./ConsumeFlow";

export const dynamic = "force-dynamic";

export default async function ConsumeScreen() {
  const ctx = await pageCtxWith("production.execute");
  const mos = await col(ctx.db)
    .productionOrders.find({ siteId: ctx.site._id, status: { $in: ["RELEASED", "IN_PROGRESS"] } })
    .sort({ plannedDate: 1 })
    .limit(30)
    .toArray();
  const view: MoView[] = mos.map((m) => ({
    id: m._id.toHexString(),
    code: m.code,
    status: m.status,
    productName: m.productItemName,
    tankCode: m.tankCode,
    stagingCode: m.stagingCode,
    bulkLotCode: m.bulkLotCode ?? null,
    lines: m.lines.map((l) => ({ seq: l.seq, itemCode: l.itemCode, itemName: l.itemName, requiredQty: l.requiredQty, consumedQty: l.consumedQty, uom: l.uom, tolerancePct: l.tolerancePct })),
  }));
  return <ConsumeFlow orders={view} />;
}
