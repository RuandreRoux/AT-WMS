import { notFound } from "next/navigation";
import { ObjectId } from "mongodb";
import { col } from "@/db/collections";
import { Action } from "@/components/forms";
import { RecipeEditor } from "@/components/RecipeEditor";
import { Card, fmt, KV, PageHeader, Pill, Table } from "@/components/ui";
import { can } from "@/lib/auth/permissions";
import { pageCtxWith } from "@/lib/page";

export default async function RecipePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await pageCtxWith(["production.plan", "production.execute", "production.verify", "master.manage"]);
  const { id } = await params;
  const edit = (await searchParams).edit === "1";
  if (!ObjectId.isValid(id)) notFound();
  const c = col(ctx.db);
  const r = await c.recipes.findOne({ _id: new ObjectId(id) });
  if (!r) notFound();
  const [versions, items] = await Promise.all([c.recipes.find({ code: r.code }).sort({ version: -1 }).toArray(), edit ? c.items.find({ active: true }).sort({ name: 1 }).toArray() : []]);
  const role = ctx.user.role;
  const canEdit = can(role, "production.plan") || can(role, "master.manage");
  return (
    <>
      <PageHeader
        crumbs={[{ href: "/production/recipes", label: "Recipes" }]}
        title={
          <span className="flex items-center gap-2">
            <span className="mono">{r.code}</span> v{r.version} <Pill value={r.status} />
          </span>
        }
        subtitle={r.name}
        actions={
          <>
            {r.status === "DRAFT" && can(role, "production.verify") && <Action label="Approve" className="btn btn-primary" url={`/api/recipes/${r._id}/approve`} confirm={`Approve ${r.code} v${r.version} for production?`} />}
            {canEdit && !edit && (
              <a className="btn btn-ghost" href={`/production/recipes/${r._id}?edit=1`}>
                {r.status === "DRAFT" ? "Edit draft" : "New version"}
              </a>
            )}
          </>
        }
      />
      {edit ? (
        <Card>
          <RecipeEditor
            products={items.filter((i) => i.type === "BULK").map((i) => ({ id: i._id.toHexString(), label: `${i.code} - ${i.name}`, uom: i.baseUom }))}
            items={items.filter((i) => i.type === "RAW" || i.type === "BULK").map((i) => ({ id: i._id.toHexString(), label: `${i.code} - ${i.name}`, uom: i.baseUom }))}
            initial={{
              code: r.code,
              name: r.name,
              productItemId: r.productItemId.toHexString(),
              batchSize: r.batchSize,
              batchUom: r.batchUom,
              components: r.components.map((x) => ({ itemId: x.itemId.toHexString(), qty: x.qty, tolerancePct: x.tolerancePct, notes: x.notes })),
              checks: r.checks,
              instructions: r.instructions,
            }}
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card title="Recipe">
            <KV
              items={[
                ["Product", r.productItemCode],
                ["Batch", `${r.batchSize} ${r.batchUom}`],
                ["Approved by", r.approvedBy ? `${r.approvedBy.name}, ${fmt.date(r.approvedBy.at)}` : null],
                ["Versions", versions.map((v) => `v${v.version} ${v.status.toLowerCase()}`).join(", ")],
              ]}
            />
            {r.instructions && <p className="mt-3 whitespace-pre-wrap text-[13px]">{r.instructions}</p>}
          </Card>
          <div className="space-y-4 lg:col-span-2">
            <Card title="Components" pad={false}>
              <Table head={["#", "Item", "Qty per batch", "Tolerance", "Notes"]}>
                {r.components.map((x) => (
                  <tr key={x.seq}>
                    <td>{x.seq}</td>
                    <td>
                      {x.itemName} <span className="mono text-[11px] text-ink-600">{x.itemCode}</span>
                    </td>
                    <td className="num">{fmt.qty(x.qty, x.uom)}</td>
                    <td className="num">±{x.tolerancePct}%</td>
                    <td className="text-[12px]">{x.notes}</td>
                  </tr>
                ))}
              </Table>
            </Card>
            <Card title="In-process checks" pad={false}>
              <Table head={["Code", "Check", "Limits"]} empty="None">
                {r.checks.map((x) => (
                  <tr key={x.code}>
                    <td className="mono">{x.code}</td>
                    <td>{x.name}</td>
                    <td>{x.lower != null || x.upper != null ? `${x.lower ?? "-"} to ${x.upper ?? "-"} ${x.unit}` : x.expectedText}</td>
                  </tr>
                ))}
              </Table>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
