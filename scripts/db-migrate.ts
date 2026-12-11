/** npm run db:migrate — creates collections, validators and indexes (safe to re-run). */
import "./_env";
import { getClient, getDb } from "@/db/client";
import { migrate } from "@/db/migrate";

async function main() {
  const db = await getDb();
  const report = await migrate(db);
  console.log(`Schema ${report.version} on database "${db.databaseName}"`);
  console.log(`  created: ${report.created.length ? report.created.join(", ") : "none"}`);
  console.log(`  validators re-applied: ${report.updated.length}`);
  console.log(`  indexes created: ${report.indexesCreated.length}`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => (await getClient().catch(() => null))?.close());
