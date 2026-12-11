import { BSON, type Db } from "mongodb";
import { DomainError } from "@/domain/context";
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
 *  - re-applies the validator to existing ones whose validator differs (collMod), so a re-run with
 *    nothing to change needs no more than readWrite;
 *  - creates missing indexes (existing indexes with the same name are left alone).
 */
interface CollectionOptions {
  validator?: unknown;
  validationLevel?: string;
  validationAction?: string;
}

const canonical = (v: unknown) => BSON.EJSON.stringify(v ?? null, { relaxed: false });

/** True when the collection already has exactly these rules. */
function sameRules(options: CollectionOptions, validator: unknown): boolean {
  return (
    canonical(options.validator) === canonical(validator) &&
    (options.validationLevel ?? "strict") === "strict" &&
    (options.validationAction ?? "error") === "error"
  );
}

/** Atlas answers 8000 (AtlasError) and self-managed MongoDB 13 (Unauthorized) for a missing privilege. */
function notAllowed(err: unknown): boolean {
  const e = err as { code?: number; message?: string };
  return e.code === 13 || (e.code === 8000 && /not allowed/i.test(e.message ?? ""));
}

export async function migrate(db: Db): Promise<MigrationReport> {
  const existing = new Map(
    (await db.listCollections({}).toArray()).map((c) => [c.name, (c as { options?: CollectionOptions }).options ?? {}]),
  );
  const report: MigrationReport = { version: SCHEMA_VERSION, created: [], updated: [], indexesCreated: [] };

  for (const def of COLLECTIONS) {
    if (!existing.has(def.name)) {
      await db.createCollection(def.name, {
        validator: def.validator,
        validationLevel: "strict",
        validationAction: "error",
      });
      report.created.push(def.name);
    } else if (!sameRules(existing.get(def.name)!, def.validator)) {
      try {
        await db.command({
          collMod: def.name,
          validator: def.validator,
          validationLevel: "strict",
          validationAction: "error",
        });
      } catch (err) {
        if (notAllowed(err)) {
          throw new DomainError(
            "DB_PRIVILEGE",
            `The database user is not allowed to change the rules of the ${def.name} collection. In Atlas › Database Access, give it the dbAdmin role on ${db.databaseName} (keep readWrite), wait a minute and run set-up again.`,
            500,
          );
        }
        throw err;
      }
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
