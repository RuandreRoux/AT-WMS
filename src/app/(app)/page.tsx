import Link from "next/link";
import { col } from "@/db/collections";
import { siteSettings } from "@/domain/context";
import { OPEN_PO_STATUSES } from "@/domain/purchase-orders";
import { Card, fmt, PageHeader, Pill, Stat, Table } from "@/components/ui";
import { pageCtx } from "@/lib/page";

export const metadata = { title: "Dashboard" };

const ACTIVE_LPN = ["RECEIVED", "STORED", "STAGED", "IN_PROCESS"];

export default async function Dashboard() {
  const ctx = await pageCtx();
  const c = col(ctx.db);
  const siteId = ctx.site._id;
  const settings = await siteSettings(ctx);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const in7 = new Date(today.getTime() + 7 * 86_400_000);
  const warnUntil = new Date(today.getTime() + settings.expiryWarningDays * 86_400_000);
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);

  const [openPos, overdue, arriving, qcQueue, lpnByStatus, blocked, blockedCount, expiring, tasks, tanks, locs, occupied, activeMos] = await Promise.all([
    c.purchaseOrders.countDocuments({ siteId, status: { $in: OPEN_PO_STATUSES } }),
    c.purchaseOrders.find({ siteId, status: { $in: OPEN_PO_STATUSES }, eta: { $lt: today } }).sort({ eta: 1 }).limit(8).toArray(),
    c.purchaseOrders.find({ siteId, status: { $in: OPEN_PO_STATUSES }, eta: { $gte: today, $lte: in7 } }).sort({ eta: 1 }).limit(8).toArray(),
    c.inspections.find({ siteId, status: { $ne: "COMPLETED" } }).sort({ createdAt: 1 }).limit(8).toArray(),
    c.lpns.aggregate<{ _id: string; n: number }>([{ $match: { siteId, status: { $in: ACTIVE_LPN } } }, { $group: { _id: "$qcStatus", n: { $sum: 1 } } }]).toArray(),
    c.audit.find({ siteId, action: "SCAN_BLOCKED", at: { $gte: weekAgo } }).sort({ at: -1 }).limit(6).toArray(),
    c.audit.countDocuments({ siteId, action: "SCAN_BLOCKED", at: { $gte: weekAgo } }),
    c.lots.find({ siteId, qcStatus: { $in: ["RELEASED", "QUARANTINE"] }, expiryDate: { $lte: warnUntil } }).sort({ expiryDate: 1 }).limit(8).toArray(),
    c.tasks.aggregate<{ _id: string; n: number }>([{ $match: { siteId, status: { $in: ["OPEN", "IN_PROGRESS"] } } }, { $group: { _id: "$type", n: { $sum: 1 } } }]).toArray(),
    c.locations.find({ siteId, type: "TANK", active: true }).sort({ sequence: 1 }).toArray(),
    c.locations.aggregate<{ _id: string; n: number }>([{ $match: { siteId, active: true, type: { $in: ["STORAGE", "DG_BUND", "BULK", "FG", "QUARANTINE"] } } }, { $group: { _id: "$zone", n: { $sum: 1 } } }]).toArray(),
    c.lpns.aggregate<{ _id: string; n: number }>([
      { $match: { siteId, status: { $in: ACTIVE_LPN } } },
      { $group: { _id: "$locationId" } },
      { $lookup: { from: "locations", localField: "_id", foreignField: "_id", as: "loc" } },
      { $unwind: "$loc" },
      { $match: { "loc.type": { $in: ["STORAGE", "DG_BUND", "BULK", "FG", "QUARANTINE"] } } },
      { $group: { _id: "$loc.zone", n: { $sum: 1 } } },
    ]).toArray(),
    c.productionOrders.find({ siteId, status: { $in: ["RELEASED", "IN_PROGRESS", "MIXED", "VERIFIED", "FILLING"] } }).toArray(),
  ]);
  const bulkLpns = await c.lpns.find({ _id: { $in: activeMos.map((m) => m.bulkLpnId).filter((x) => !!x) as never[] } }).toArray();
  const byStatus = Object.fromEntries(lpnByStatus.map((s) => [s._id, s.n]));
  const taskBy = Object.fromEntries(tasks.map((t) => [t._id, t.n]));
  const occ = Object.fromEntries(occupied.map((o) => [o._id, o.n]));

  return (
    <>
      <PageHeader title={`${ctx.site.name} warehouse`} subtitle={`${ctx.site.code} · ${now.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", timeZone: ctx.site.timezone })}`} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Open POs" value={openPos} hint={`${overdue.length} overdue`} href="/orders" tone={overdue.length ? "warn" : undefined} />
        <Stat label="Arriving 7 days" value={arriving.length} href="/orders?view=eta" />
        <Stat label="QC queue" value={qcQueue.length} hint={qcQueue[0] ? `oldest ${fmt.ago(qcQueue[0].createdAt)}` : "all clear"} href="/quality" tone={qcQueue.length ? "warn" : "ok"} />
        <Stat label="LPNs in quarantine" value={byStatus.QUARANTINE ?? 0} hint={`${byStatus.RELEASED ?? 0} released`} href="/inventory/lpns?qc=QUARANTINE" />
        <Stat label="Blocked scans (7 days)" value={blockedCount} hint="Unreleased stock scanned" href="/quality/blocked" tone={blockedCount ? "danger" : undefined} />
        <Stat label="Open tasks" value={Object.values(taskBy).reduce((a, b) => a + b, 0)} hint={`${taskBy.PUTAWAY ?? 0} putaway · ${taskBy.PICK ?? 0} pick`} href="/tasks" />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card title="QC queue" actions={<Link className="link text-[12px]" href="/quality">All</Link>} pad={false}>
          <Table head={["Inspection", "Item", "Batch", "Waiting", "Outcome"]} empty="Nothing waiting for QC">
            {qcQueue.map((i) => (
              <tr key={i._id.toHexString()}>
                <td>
                  <Link className="link mono" href={`/quality/inspections/${i._id}`}>
                    {i.code}
                  </Link>
                  <div className="text-[11px] text-ink-600">{i.type}</div>
                </td>
                <td>{i.itemName}</td>
                <td className="mono">{i.lotCode}</td>
                <td>{fmt.ago(i.createdAt)}</td>
                <td>
                  <Pill value={i.outcome} />
                </td>
              </tr>
            ))}
          </Table>
        </Card>

        <Card title="Tanks" actions={<Link className="link text-[12px]" href="/production">Production</Link>} pad={false}>
          <Table head={["Tank", "Capacity", "Order", "Status", "In tank"]}>
            {tanks.map((t) => {
              const mo = activeMos.find((m) => m.tankLocationId.equals(t._id));
              const bulk = mo?.bulkLpnId ? bulkLpns.find((b) => b._id.equals(mo.bulkLpnId!)) : null;
              return (
                <tr key={t._id.toHexString()}>
                  <td className="mono font-semibold">{t.code}</td>
                  <td className="num">{fmt.qty(t.capacityQty, "L")}</td>
                  <td>{mo ? <Link className="link mono" href={`/production/${mo._id}`}>{mo.code}</Link> : <span className="text-ink-400">Free</span>}</td>
                  <td>{mo ? <Pill value={mo.status} /> : null}</td>
                  <td className="num">{bulk ? fmt.qty(bulk.qty, bulk.uom) : "-"}</td>
                </tr>
              );
            })}
          </Table>
        </Card>

        <Card title="Overdue purchase orders" actions={<Link className="link text-[12px]" href="/orders?view=overdue">All</Link>} pad={false}>
          <Table head={["PO", "Supplier", "ETA", "Late", "Status"]} empty="No overdue orders">
            {overdue.map((p) => (
              <tr key={p._id.toHexString()}>
                <td>
                  <Link className="link mono" href={`/orders/${p._id}`}>
                    {p.poNumber}
                  </Link>
                </td>
                <td>{p.supplierName}</td>
                <td>{fmt.date(p.eta)}</td>
                <td className="num font-semibold text-danger">{-(fmt.days(p.eta) ?? 0)} d</td>
                <td>
                  <Pill value={p.status} />
                </td>
              </tr>
            ))}
          </Table>
        </Card>

        <Card title="Arriving in the next 7 days" pad={false}>
          <Table head={["PO", "Supplier", "Origin", "ETA", "Status"]} empty="Nothing due this week">
            {arriving.map((p) => (
              <tr key={p._id.toHexString()}>
                <td>
                  <Link className="link mono" href={`/orders/${p._id}`}>
                    {p.poNumber}
                  </Link>
                </td>
                <td>{p.supplierName}</td>
                <td>{p.originCountry ?? "-"}</td>
                <td>{fmt.date(p.eta)}</td>
                <td>
                  <Pill value={p.status} />
                </td>
              </tr>
            ))}
          </Table>
        </Card>

        <Card title="Blocked scans" actions={<Link className="link text-[12px]" href="/quality/blocked">All</Link>} pad={false}>
          <Table head={["When", "Who", "LPN", "Reason"]} empty="No blocked scans this week">
            {blocked.map((b) => {
              const d = (b.details ?? {}) as Record<string, string>;
              return (
                <tr key={b._id.toHexString()}>
                  <td>{fmt.dateTime(b.at, ctx.site.timezone)}</td>
                  <td>{b.userName}</td>
                  <td>
                    <Link className="link mono" href={`/inventory/lpns/${b.entityCode}`}>
                      {b.entityCode}
                    </Link>
                    <div className="text-[11px] text-ink-600">{d.itemName}</div>
                  </td>
                  <td>
                    <Pill value={d.code} tone="danger" />
                    <div className="text-[11px] text-ink-600">{d.action}</div>
                  </td>
                </tr>
              );
            })}
          </Table>
        </Card>

        <Card title={`Expiring within ${settings.expiryWarningDays} days`} pad={false}>
          <Table head={["Batch", "Item", "Expiry", "Days", "QC"]} empty="Nothing close to expiry">
            {expiring.map((l) => {
              const days = fmt.days(l.expiryDate) ?? 0;
              return (
                <tr key={l._id.toHexString()}>
                  <td>
                    <Link className="link mono" href={`/inventory/lots/${l._id}`}>
                      {l.code}
                    </Link>
                  </td>
                  <td>{l.itemName}</td>
                  <td>{fmt.date(l.expiryDate)}</td>
                  <td className={`num font-semibold ${days < 0 ? "text-danger" : "text-[#8a5800]"}`}>{days}</td>
                  <td>
                    <Pill value={l.qcStatus} />
                  </td>
                </tr>
              );
            })}
          </Table>
        </Card>

        <Card title="Storage use by zone" className="xl:col-span-2">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {locs.map((z) => {
              const used = occ[z._id] ?? 0;
              const pct = Math.round((used / z.n) * 100);
              return (
                <div key={z._id}>
                  <div className="flex justify-between text-[12px]">
                    <span className="font-semibold text-ink-800">{z._id}</span>
                    <span className="text-ink-600">
                      {used}/{z.n} · {pct}%
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-ink-100">
                    <div className={`h-full rounded-full ${pct > 90 ? "bg-danger" : pct > 75 ? "bg-warn" : "bg-brand"}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </>
  );
}
