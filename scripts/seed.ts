/**
 * npm run seed                 base data (sites, layouts, items, specs, reference data)
 * npm run seed -- --demo       base data plus the DEMO- set (suppliers, products, recipes, POs)
 * npm run seed -- --remove-demo
 */
import "./_env";
import { getClient, getDb } from "@/db/client";
import { migrate } from "@/db/migrate";
import { seedBase } from "@/db/seed/base";
import { removeDemo, seedDemo } from "@/db/seed/demo";

async function main() {
  const args = new Set(process.argv.slice(2));
  const db = await getDb();
  await migrate(db);
  if (args.has("--remove-demo")) {
    const { kept } = await removeDemo(db);
    console.log(kept.length ? `Demo data removed. Kept because in use: ${kept.join(", ")}` : "Demo data removed.");
    return;
  }
  console.log("Base:", await seedBase(db));
  if (args.has("--demo")) console.log("Demo:", await seedDemo(db));
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => (await getClient().catch(() => null))?.close());
