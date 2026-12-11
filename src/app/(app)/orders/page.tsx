import Link from "next/link";
import type { Filter } from "mongodb";
import { col } from "@/db/collections";
import type { PurchaseOrderDoc } from "@/db/types";
import { escapeRegex } from "@/domain/context";
import { OPEN_PO_STATUSES } from "@/domain/purchase-orders";
import { Card, fmt, PageHeader, Pill, Table, Tabs } from "@/components/ui";
import { can } from "@/lib/auth/permissions";
import { pageCtxWith, sp } from "@/lib/page";

export const metadata = { title: "Open orders" };

const BOARD: PurchaseOrderDoc["status"][] = ["OPEN", "CONFIRMED", "IN_TRANSIT", "AT_PORT", "CUSTOMS", "ARRIVED", "PARTIALLY_RECEIVED"];

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await pageCtxWith("po.view");
  const params = await searchParams;
  const view = sp(params, "view") || "open";
  const q = sp(params, "q").trim();
  const c = col(ctx.db);
  const today = new Date(new Date().setHours(0, 0, 0, 0));
  const filter: Filter<PurchaseOrderDoc> = { siteId: ctx.site._id };
  if (view === "open" || view === "board" || view === "eta") filter.status = { $in: OPEN_PO_STATUSES };
  if (view === "overdue") Object.assign(filter, { status: { $in: OPEN_PO_STATUSES }, eta: { $lt: today } });
  if (view === "closed") filter.status = { $in: ["RECEIVED", "CLOSED", "CANCELLED"] };
  if (q) {
    const re = new RegExp(escapeRegex(q), "i");
    filter.$or = [{ poNumber: re }, { supplierName: re }, { supplierCode: re }, { "lines.itemCode": re }, { "lines.itemName": re }, { reference: re }];
  }
  const sort: Record<string, 1 | -1> = view === "closed" ? { updatedAt: -1 } : { eta: 1, poNumber: 1 };
  const pos = await c.purchaseOrders.find(filter).sort(sort).limit(300).toArray();
  const counts = {
    open: await c.purchaseOrders.countDocuments({ siteId: ctx.site._id, status: { $in: OPEN_PO_STATUSES } }),
    overdue: await c.purchaseOrders.countDocuments({ siteId: ctx.site._id, status: { $in: OPEN_PO_STATUSES }, eta: { $lt: today } }),
  };
  const manage = can(ctx.user.role, "po.manage");
  const base = (v: string) => `/orders?view=${v}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  const progress = (p: PurchaseOrderDoc) => {
    const ordered = p.lines.reduce((a, l) => a + l.qtyOrdered, 0);
    const got = p.lines.reduce((a, l) => a + l.qtyReceived, 0);
    return ordered ? Math.min(100, Math.round((got / ordered) * 100)) : 0;
  };

  return (
    <>
      <PageHeader
        title="Open orders"
        subtitle="Purchase orders from order to receipt, with shipping milestones for global imports."
        actions={
          <>
            <a className="btn btn-ghost" download href={`/api/export/pos?view=${view}`}>
              Export CSV
            </a>
            <Link className="btn btn-ghost" href="/orders/shipments">
              Inbound shipments
            </Link>
            {manage && (
              <>
                <Link className="btn btn-ghost" href="/orders/import">
                  Import
                </Link>
                <Link className="btn btn-primary" href="/orders/new">
                  New PO
                </Link>
              </>
            )}
          </>
        }
      />
      <Tabs
        current={base(view)}
        tabs={[
          { href: base("open"), label: "Open", count: counts.open },
          { href: base("overdue"), label: "Overdue", count: counts.overdue },
          { href: base("board"), label: "Board" },
          { href: base("closed"), label: "Closed" },
          { href: base("all"), label: "All" },
        ]}
      />
      <form className="mb-4 flex max-w-md gap-2">
        <input type="hidden" name="view" value={view} />
        <input className="input" name="q" defaultValue={q} placeholder="Search PO, supplier or item" />
        <button className="btn btn-ghost">Search</button>
      </form>

      {view === "board" ? (
        <div className="flex gap-3 overflow-x-auto pb-3">
          {BOARD.map((s) => {
            const list = pos.filter((p) => p.status === s);
            return (
              <div key={s} className="w-64 flex-none">
                <div className="mb-2 flex items-center justify-between">
                  <Pill value={s} />
                  <span className="text-[12px] text-ink-600">{list.length}</span>
                </div>
                <div className="space-y-2">
                  {list.map((p) => {
                    const late = p.eta && p.eta < today;
                    return (
                      <Link key={p._id.toHexString()} href={`/orders/${p._id}`} className={`card block p-3 hover:shadow-lift ${late ? "border-l-4 border-l-danger" : ""}`}>
                        <div className="mono text-[12px] font-semibold text-brand">{p.poNumber}</div>
                        <div className="text-[13px] font-semibold text-ink-900">{p.supplierName}</div>
                        <div className="mt-1 text-[12px] text-ink-600">
                          {p.lines.length} line{p.lines.length === 1 ? "" : "s"} · {p.originCountry ?? "-"} · {p.shippingMode ?? ""}
                        </div>
                        <div className={`mt-1 text-[12px] ${late ? "font-semibold text-danger" : "text-ink-600"}`}>ETA {fmt.date(p.eta)}</div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Card pad={false}>
          <Table head={["PO", "Supplier", "Origin", "Mode", "Ordered", "ETA", "Days", "Received", "Status"]} empty="No purchase orders match">
            {pos.map((p) => {
              const days = fmt.days(p.eta);
              const open = OPEN_PO_STATUSES.includes(p.status);
              const pct = progress(p);
              return (
                <tr key={p._id.toHexString()}>
                  <td>
                    <Link className="link mono" href={`/orders/${p._id}`}>
                      {p.poNumber}
                    </Link>
                    <div className="text-[11px] text-ink-600">{p.lines.map((l) => l.itemCode).join(", ")}</div>
                  </td>
                  <td>{p.supplierName}</td>
                  <td>{p.originCountry ?? "-"}</td>
                  <td>{p.shippingMode ?? "-"}</td>
                  <td>{fmt.date(p.orderDate)}</td>
                  <td>{fmt.date(p.eta)}</td>
                  <td className={`num ${open && days !== null && days < 0 ? "font-semibold text-danger" : ""}`}>{open && days !== null ? (days < 0 ? `${-days} late` : `in ${days}`) : "-"}</td>
                  <td style={{ minWidth: 110 }}>
                    <div className="h-1.5 overflow-hidden rounded-full bg-ink-100">
                      <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="mt-0.5 text-[11px] text-ink-600">{pct}%</div>
                  </td>
                  <td>
                    <Pill value={p.status} />
                  </td>
                </tr>
              );
            })}
          </Table>
        </Card>
      )}
    </>
  );
}
