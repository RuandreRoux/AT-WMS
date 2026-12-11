import { MongoClient, type Db } from "mongodb";
import { col } from "@/db/collections";
import { migrate } from "@/db/migrate";
import { seedBase } from "@/db/seed/base";
import { seedDemo } from "@/db/seed/demo";
import type { Role, SiteDoc, UserDoc } from "@/db/types";
import type { Ctx } from "@/domain/context";
import { bootstrapAdmin, createUser } from "@/domain/users";

export const URI = process.env.TEST_MONGODB_URI ?? "mongodb://localhost:27017/?replicaSet=rs0";
export const PASSWORD = "Test-Passw0rd!";

export interface World {
  client: MongoClient;
  db: Db;
  site: SiteDoc;
  as: Record<"admin" | "operator" | "inspector" | "qcManager" | "prodOperator" | "supervisor" | "viewer", Ctx>;
}

/** A fresh database per test file, seeded with base and demo data and one user per role. */
export async function makeWorld(name: string): Promise<World> {
  const client = await new MongoClient(URI, { writeConcern: { w: "majority" }, readConcern: { level: "majority" } }).connect();
  const db = client.db(`agri_wms_test_${name}_${Date.now().toString(36)}`);
  await migrate(db);
  await seedBase(db);
  await seedDemo(db);
  const site = (await col(db).sites.findOne({ code: "AU-DB" }))!;
  const admin = await bootstrapAdmin(db, { username: "admin", name: "Admin User", password: PASSWORD });
  const adminCtx: Ctx = { db, site, user: admin };
  const mk = async (username: string, name: string, role: Role): Promise<Ctx> => {
    const u: UserDoc = await createUser(adminCtx, { username, name, role, siteIds: [site._id.toHexString()], password: PASSWORD, mustChangePassword: false });
    return { db, site, user: u };
  };
  return {
    client,
    db,
    site,
    as: {
      admin: adminCtx,
      operator: await mk("olivia", "Olivia Operator", "WAREHOUSE_OPERATOR"),
      inspector: await mk("qci", "Ian Inspector", "QC_INSPECTOR"),
      qcManager: await mk("qcm", "Quinn QC Manager", "QC_MANAGER"),
      prodOperator: await mk("prod", "Pat Production", "PRODUCTION_OPERATOR"),
      supervisor: await mk("sup", "Sam Supervisor", "PRODUCTION_SUPERVISOR"),
      viewer: await mk("view", "Vic Viewer", "VIEWER"),
    },
  };
}

export async function dropWorld(w: World | undefined) {
  if (!w) return;
  await w.db.dropDatabase().catch(() => {});
  await w.client.close();
}

/** Expects a DomainError with the given code. */
export async function rejects(p: Promise<unknown>, code: string) {
  try {
    await p;
  } catch (err) {
    const got = (err as { code?: string }).code;
    if (got !== code) throw new Error(`Expected ${code}, got ${got}: ${(err as Error).message}`);
    return err as Error & { code: string; details?: Record<string, unknown> };
  }
  throw new Error(`Expected ${code}, but it succeeded`);
}
