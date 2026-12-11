import { col } from "@/db/collections";
import { pageCtxWith } from "@/lib/page";
import { PickFlow, type PickTaskView } from "./PickFlow";

export const dynamic = "force-dynamic";

export default async function PickScreen() {
  const ctx = await pageCtxWith("pick");
  const tasks = await col(ctx.db)
    .tasks.find({ siteId: ctx.site._id, type: "PICK", status: { $in: ["OPEN", "IN_PROGRESS"] } })
    .sort({ priority: 1, createdAt: 1 })
    .limit(100)
    .toArray();
  const view: PickTaskView[] = tasks.map((t) => ({
    id: t._id.toHexString(),
    code: t.code,
    refCode: t.refCode ?? null,
    itemCode: t.itemCode ?? null,
    itemName: t.itemName ?? null,
    lotCode: t.lotCode ?? null,
    lpnCode: t.lpnCode ?? null,
    fromLocationCode: t.fromLocationCode ?? null,
    toLocationCode: t.toLocationCode ?? null,
    qty: t.qty ?? 0,
    qtyDone: t.qtyDone,
    uom: t.uom ?? "",
    priority: t.priority,
  }));
  return <PickFlow tasks={view} />;
}
