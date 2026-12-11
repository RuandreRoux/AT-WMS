import Link from "next/link";
import { col } from "@/db/collections";
import { Card, PageHeader, Pill, Table } from "@/components/ui";
import { can } from "@/lib/auth/permissions";
import { pageCtxWith } from "@/lib/page";

export const metadata = { title: "Recipes" };

export default async function Recipes() {
  const ctx = await pageCtxWith(["production.plan", "production.execute", "production.verify", "master.manage"]);
  const recipes = await col(ctx.db).recipes.find({ status: { $in: ["APPROVED", "DRAFT"] } }).sort({ code: 1, version: -1 }).toArray();
  return (
    <>
      <PageHeader
        crumbs={[{ href: "/production", label: "Production" }]}
        title="Recipes"
        subtitle="Versioned bills of materials. A production order copies the approved version, so later edits never change a batch already made."
        actions={
          (can(ctx.user.role, "production.plan") || can(ctx.user.role, "master.manage")) && (
            <Link className="btn btn-primary" href="/production/recipes/new">
              New recipe
            </Link>
          )
        }
      />
      <Card pad={false}>
        <Table head={["Recipe", "Name", "Product", "Batch", "Components", "Version", "Status"]} empty="No recipes">
          {recipes.map((r) => (
            <tr key={r._id.toHexString()}>
              <td>
                <Link className="link mono" href={`/production/recipes/${r._id}`}>
                  {r.code}
                </Link>
              </td>
              <td>{r.name}</td>
              <td className="mono text-[12px]">{r.productItemCode}</td>
              <td className="num">
                {r.batchSize} {r.batchUom}
              </td>
              <td className="text-[12px]">{r.components.map((x) => x.itemName).join(", ")}</td>
              <td>v{r.version}</td>
              <td>
                <Pill value={r.status} />
              </td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
