/**
 * npm run import:raw -- <path to QC-INC workbook.xlsx>
 * Reads the RAW_DETAILS sheet and adds new raw materials, or new DRAFT spec versions where a
 * spec has changed. Same logic as Admin › Import in the app.
 */
import "./_env";
import { readSheet } from "read-excel-file/node";
import { getClient, getDb } from "@/db/client";
import { col } from "@/db/collections";
import { migrate } from "@/db/migrate";
import { importRawDetails } from "@/domain/raw-import";
import { systemCtx } from "@/domain/system";

async function main() {
  const file = process.argv[2];
  if (!file) {
    console.error("Usage: npm run import:raw -- <workbook.xlsx>");
    process.exitCode = 2;
    return;
  }
  const rows = await readSheet(file, "RAW_DETAILS");
  const db = await getDb();
  await migrate(db);
  const site = await col(db).sites.findOne({ isPilot: true });
  if (!site) throw new Error("Run `npm run seed` first");
  const report = await importRawDetails(systemCtx(db, site), rows as never);
  console.log(`Created ${report.created.length}, new spec drafts ${report.newSpecDrafts.length}, unchanged ${report.unchanged}`);
  for (const f of report.flagged) console.log(`  ${f.code}: ${f.flags.join("; ")}`);
  for (const p of report.problems) console.log(`  ! ${p}`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => (await getClient().catch(() => null))?.close());
