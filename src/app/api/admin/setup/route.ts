import { z } from "zod";
import { getDb } from "@/db/client";
import { migrate } from "@/db/migrate";
import { seedBase } from "@/db/seed/base";
import { seedDemo } from "@/db/seed/demo";
import { DomainError } from "@/domain/context";
import { bootstrapAdmin } from "@/domain/users";
import { errorResponse, fail, json } from "@/lib/api";
import { blocked, bump, clientAddress } from "@/lib/auth/sessions";
import { bearerMatches } from "@/lib/secret";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Input = z.object({
  demo: z.boolean().optional(),
  admin: z
    .object({ username: z.string().trim().min(3).max(40), name: z.string().trim().min(2).max(80), password: z.string().min(8).max(200) })
    .optional()
    .nullable(),
});

/**
 * One-time (and safe to repeat) set-up: apply validators and indexes, load base data, optionally
 * the DEMO- set, and create the first administrator. Needs "Authorization: Bearer <SETUP_TOKEN>".
 */
export async function POST(req: Request) {
  try {
    const db = await getDb();
    const key = `setup:${await clientAddress()}`;
    if (await blocked(db, key, 10)) return fail(429, "Too many attempts. Try again in 15 minutes.", "THROTTLED");
    if (!bearerMatches(req, process.env.SETUP_TOKEN)) {
      await bump(db, key);
      return fail(process.env.SETUP_TOKEN ? 403 : 404, process.env.SETUP_TOKEN ? "Wrong set-up token" : "Set-up is not enabled (SETUP_TOKEN is not configured)", "FORBIDDEN");
    }
    const input = Input.parse(await req.json().catch(() => ({})));
    const migrations = await migrate(db);
    const base = await seedBase(db);
    const demo = input.demo ? await seedDemo(db) : null;
    let admin: string;
    if (input.admin) {
      try {
        admin = `created ${(await bootstrapAdmin(db, input.admin)).username}`;
      } catch (e) {
        if (e instanceof DomainError && e.code === "ALREADY_SET_UP") admin = "skipped: an administrator already exists";
        else throw e;
      }
    } else admin = "not requested";
    return json({ ok: true, migrations, base, demo, admin });
  } catch (err) {
    return errorResponse(err);
  }
}
