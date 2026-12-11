import Link from "next/link";
import { col } from "@/db/collections";
import { Action } from "@/components/forms";
import { Card, fmt, PageHeader, Pill, Table, Tabs } from "@/components/ui";
import { can } from "@/lib/auth/permissions";
import { pageCtxWith, sp } from "@/lib/page";

export const metadata = { title: "Tasks" };

const TYPES = ["PUTAWAY", "PICK", "MOVE", "REPLENISH"];

export default async function Tasks({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await pageCtxWith(["putaway", "pick", "move"]);
  const params = await searchParams;
  const type = sp(params, "type");
  const done = sp(params, "done") === "1";
  const c = col(ctx.db);
  const filter: Record<string, unknown> = { siteId: ctx.site._id, status: done ? { $in: ["DONE", "CANCELLED"] } : { $in: ["OPEN", "IN_PROGRESS"] } };
  if (type) filter.type = type;
  const [tasks, counts] = await Promise.all([
    c.tasks.find(filter).sort(done ? { updatedAt: -1 } : { priority: 1, createdAt: 1 }).limit(400).toArray(),
    c.tasks.aggregate<{ _id: string; n: number }>([{ $match: { siteId: ctx.site._id, status: { $in: ["OPEN", "IN_PROGRESS"] } } }, { $group: { _id: "$type", n: { $sum: 1 } } }]).toArray(),
  ]);
  const n = (t: string) => counts.find((x) => x._id === t)?.n;
  const role = ctx.user.role;
  const tz = ctx.site.timezone;
  return (
    <>
      <PageHeader
        title="Tasks"
        subtitle="Directed work for the floor: put away received stock, pick released stock to staging, and move stock. Best done on the scanner."
        actions={
          <Link className="btn btn-primary" href="/m">
            Open scanner
          </Link>
        }
      />
      <Tabs
        current={done ? "/tasks?done=1" : type ? `/tasks?type=${type}` : "/tasks"}
        tabs={[{ href: "/tasks", label: "All open", count: counts.reduce((a, x) => a + x.n, 0) }, ...TYPES.map((t) => ({ href: `/tasks?type=${t}`, label: t.charAt(0) + t.slice(1).toLowerCase(), count: n(t) })), { href: "/tasks?done=1", label: "Done" }]}
      />
      <Card pad={false}>
        <Table head={["Task", "Type", "For", "Item", "LPN / batch", "Qty", "From", "To", "Age", ""]} empty={done ? "Nothing yet" : "No open tasks"}>
          {tasks.map((t) => (
            <tr key={t._id.toHexString()}>
              <td className="mono">
                {t.code}
                {t.priority <= 1 && !done && <Pill value="URGENT" tone="danger" />}
              </td>
              <td>
                <Pill value={t.type} tone="info" />
                {done && <Pill value={t.status} tone="muted" />}
              </td>
              <td className="mono text-[12px]">{t.refCode}</td>
              <td>{t.itemName}</td>
              <td className="text-[12px]">
                {t.lpnCode ? (
                  <Link className="link mono" href={`/inventory/lpns/${t.lpnCode}`}>
                    {t.lpnCode}
                  </Link>
                ) : null}
                <div className="mono">{t.lotCode}</div>
              </td>
              <td className="num">
                {fmt.qty(t.qty, t.uom)}
                {t.qtyDone > 0 && t.qtyDone < (t.qty ?? 0) && <div className="text-[11px] text-ink-600">{fmt.qty(t.qtyDone)} done</div>}
              </td>
              <td className="mono">{t.fromLocationCode}</td>
              <td className="mono">{t.toLocationCode ?? <span className="text-ink-600">directed</span>}</td>
              <td className="text-[12px]">{done ? `${t.completedBy?.name ?? ""} ${fmt.dateTime(t.updatedAt, tz)}` : fmt.ago(t.createdAt)}</td>
              <td className="whitespace-nowrap">
                {!done && (t.type === "PUTAWAY" || t.type === "MOVE") && t.lpnCode && (can(role, "putaway") || can(role, "move")) && (
                  <Action
                    label="Confirm"
                    className="btn btn-sm btn-primary"
                    url="/api/lpns/move"
                    body={{ lpnCode: t.lpnCode }}
                    fields={[{ name: "toLocationCode", label: "Location scanned", type: "text", required: true, upper: true, defaultValue: t.toLocationCode ?? "" }]}
                    submitLabel="Confirm move"
                  />
                )}
                {!done && t.type === "PICK" && can(role, "pick") && (
                  <Action
                    label="Pick"
                    className="btn btn-sm btn-primary"
                    url={`/api/tasks/${t._id}/pick`}
                    intro="Scan the LPN you are picking. The QC gate refuses anything not released."
                    fields={[
                      { name: "lpnCode", label: "LPN scanned", type: "text", required: true, upper: true },
                      { name: "qty", label: `Quantity (${t.uom}), blank for all`, type: "number", step: "any", min: 0 },
                    ]}
                    submitLabel="Confirm pick"
                    success="Picked {qty} {uom} from {pickedLpnCode}"
                  />
                )}
                {!done && t.type !== "PICK" && can(role, "move") && <Action label="Cancel" className="btn btn-sm btn-ghost" url={`/api/tasks/${t._id}/cancel`} confirm={`Cancel ${t.code}?`} />}
              </td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
