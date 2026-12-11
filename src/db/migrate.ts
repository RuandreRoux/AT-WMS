import type { Db } from "mongodb";
import { COLLECTIONS } from "./schema";

/** Bump when COLLECTIONS changes in a way that should be recorded as a new migration. */
export const SCHEMA_VERSION = "2026-12-11.1";

export interface MigrationReport {
  version: string;
  created: string[];
  updated: string[];
  indexesCreated: string[];
}

/**
 * Brings the database in line with src/db/schema.ts. Safe to run any number of times:
 *  - creates missing collections with their validator;
 *  - re-applies the validator to existing ones (collMod);
 *  - creates missing indexes (existing indexes with the same name are left alone).
 */
export async function migrate(db: Db): Promise<MigrationReport> {
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  const report: MigrationReport = { version: SCHEMA_VERSION, created: [], updated: [], indexesCreated: [] };

  for (const def of COLLECTIONS) {
    if (!existing.has(def.name)) {
      await db.createCollection(def.name, {
        validator: def.validator,
        validationLevel: "strict",
        validationAction: "error",
      });
      report.created.push(def.name);
    } else {
      await db.command({
        collMod: def.name,
        validator: def.validator,
        validationLevel: "strict",
        validationAction: "error",
      });
      report.updated.push(def.name);
    }
    if (def.indexes.length) {
      const have = new Set((await db.collection(def.name).indexes()).map((i) => i.name));
      const missing = def.indexes.filter((i) => !have.has(i.name!));
      if (missing.length) {
        await db.collection(def.name).createIndexes(missing);
        report.indexesCreated.push(...missing.map((i) => `${def.name}.${i.name}`));
      }
    }
  }

  await db.collection<{ _id: string; appliedAt: Date; description: string }>("migrations").updateOne(
    { _id: `schema:${SCHEMA_VERSION}` },
    { $setOnInsert: { appliedAt: new Date(), description: `Collections, validators and indexes (${COLLECTIONS.length} collections)` } },
    { upsert: true },
  );
  return report;
}
