import { col } from "@/db/collections";
import { RecipeEditor } from "@/components/RecipeEditor";
import { Card, PageHeader } from "@/components/ui";
import { pageCtxWith } from "@/lib/page";

export const metadata = { title: "New recipe" };

export default async function NewRecipe() {
  const ctx = await pageCtxWith(["production.plan", "master.manage"]);
  const items = await col(ctx.db).items.find({ active: true }).sort({ name: 1 }).toArray();
  return (
    <>
      <PageHeader crumbs={[{ href: "/production/recipes", label: "Recipes" }]} title="New recipe" subtitle="Saved as a draft. A production supervisor approves it before it can be used." />
      <Card>
        <RecipeEditor
          products={items.filter((i) => i.type === "BULK").map((i) => ({ id: i._id.toHexString(), label: `${i.code} - ${i.name}`, uom: i.baseUom }))}
          items={items.filter((i) => i.type === "RAW" || i.type === "BULK").map((i) => ({ id: i._id.toHexString(), label: `${i.code} - ${i.name}`, uom: i.baseUom }))}
        />
      </Card>
    </>
  );
}
