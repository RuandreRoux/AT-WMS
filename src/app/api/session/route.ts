import { ObjectId } from "mongodb";
import { z } from "zod";
import { getDb } from "@/db/client";
import { col } from "@/db/collections";
import { errorResponse, fail, json, sameOrigin } from "@/lib/api";
import { fakeVerify, verifyPassword } from "@/lib/auth/passwords";
import { clearFailures, clientAddress, currentSession, endSession, recordFailure, signInBlocked, startSession } from "@/lib/auth/sessions";

export const dynamic = "force-dynamic";

const schema = z.object({ username: z.string().trim().toLowerCase().min(1).max(80), password: z.string().min(1).max(200) });

/** Sign in. The same answer for a wrong username or a wrong password; repeated failures lock for 15 minutes. */
export async function POST(req: Request) {
  try {
    if (!sameOrigin(req)) return fail(403, "Request refused");
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, "Enter your username and password");
    const { username, password } = parsed.data;
    const db = await getDb();
    const address = await clientAddress();
    if (await signInBlocked(db, username, address)) return fail(429, "Too many attempts. Wait 15 minutes and try again.", "LOCKED");
    const user = await col(db).users.findOne({ username });
    const ok = user && (user.active || user.pending) ? await verifyPassword(password, user.passwordHash) : (await fakeVerify(), false);
    if (!ok || !user) {
      await recordFailure(db, username, address);
      return fail(401, "Wrong username or password", "BAD_LOGIN");
    }
    // Only told to someone who knows the password they chose when signing up.
    if (user.pending) return fail(403, "Your account is waiting for approval. Your administrator will let you know when you can sign in.", "PENDING");
    await clearFailures(db, username);
    await startSession(db, user);
    await col(db).audit.insertOne({ _id: new ObjectId(), siteId: null, action: "SIGNED_IN", entityType: "USER", entityId: user._id, entityCode: user.username, userId: user._id, userName: user.name, ip: address, at: new Date() });
    return json({ user: { name: user.name, role: user.role, mustChangePassword: user.mustChangePassword } });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function GET() {
  try {
    const db = await getDb();
    const s = await currentSession(db);
    if (!s) return fail(401, "Signed out", "SIGNED_OUT");
    return json({ user: { name: s.user.name, username: s.user.username, role: s.user.role, mustChangePassword: s.user.mustChangePassword }, site: s.site ? { id: s.site._id, code: s.site.code, name: s.site.name } : null });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function DELETE(req: Request) {
  try {
    if (!sameOrigin(req)) return fail(403, "Request refused");
    await endSession(await getDb());
    return json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
