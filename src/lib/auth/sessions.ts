import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import type { Db, ObjectId } from "mongodb";
import { col } from "@/db/collections";
import type { SiteDoc, UserDoc } from "@/db/types";

/**
 * Sign-in is by individual account. A session is a random token in an httpOnly cookie; only
 * its SHA-256 is stored. The server decides when a session ends:
 *  - on sign-out, immediately;
 *  - after 60 minutes with no request (long enough for a scanner left in a holster on shift);
 *  - after 12 hours regardless.
 */
export const COOKIE = "wms_session";
export const SESSION_HOURS = 12;
const IDLE_MS = 60 * 60 * 1000;
const TOUCH_EVERY_MS = 30 * 1000;

const digest = (token: string) => createHash("sha256").update(token).digest("hex");

// ---------- Guessing limits ----------

const WINDOW_MS = 15 * 60 * 1000;
export const MAX_PER_USERNAME = 10;
const MAX_PER_ADDRESS = 30;

export async function clientAddress(): Promise<string> {
  const forwarded = (await headers()).get("x-forwarded-for") ?? "";
  return forwarded.split(",")[0].trim() || "unknown";
}

export async function blocked(db: Db, key: string, max: number): Promise<boolean> {
  const doc = await col(db).throttle.findOne({ _id: key });
  if (!doc) return false;
  if (doc.expiresAt.getTime() <= Date.now()) {
    await col(db).throttle.deleteOne({ _id: key });
    return false;
  }
  return doc.count >= max;
}

export async function signInBlocked(db: Db, username: string, address: string): Promise<boolean> {
  const [byName, byAddress] = await Promise.all([
    blocked(db, `user:${username}`, MAX_PER_USERNAME),
    blocked(db, `addr:${address}`, MAX_PER_ADDRESS),
  ]);
  return byName || byAddress;
}

export async function bump(db: Db, key: string): Promise<void> {
  const expiresAt = new Date(Date.now() + WINDOW_MS);
  await col(db).throttle.updateOne({ _id: key }, { $inc: { count: 1 }, $setOnInsert: { expiresAt } }, { upsert: true });
}

export async function recordFailure(db: Db, username: string, address: string): Promise<void> {
  await Promise.all([bump(db, `user:${username}`), bump(db, `addr:${address}`)]);
}

export async function clearFailures(db: Db, username: string): Promise<void> {
  await col(db).throttle.deleteOne({ _id: `user:${username}` });
}

// ---------- Sites a user may work in ----------

export function userSiteFilter(user: UserDoc): Record<string, unknown> {
  return user.allSites ? { active: true } : { _id: { $in: user.siteIds }, active: true };
}

export async function sitesForUser(db: Db, user: UserDoc): Promise<SiteDoc[]> {
  return col(db).sites.find(userSiteFilter(user)).sort({ isPilot: -1, code: 1 }).toArray();
}

async function resolveSite(db: Db, user: UserDoc, wanted?: ObjectId | null): Promise<SiteDoc | null> {
  const sites = await sitesForUser(db, user);
  if (!sites.length) return null;
  const pick = (id?: ObjectId | null) => (id ? sites.find((s) => s._id.equals(id)) : undefined);
  return pick(wanted) ?? pick(user.defaultSiteId) ?? sites[0];
}

// ---------- Sessions ----------

export async function startSession(db: Db, user: UserDoc): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const site = await resolveSite(db, user, user.defaultSiteId);
  await col(db).sessions.insertOne({
    _id: digest(token),
    userId: user._id,
    siteId: site?._id ?? null,
    createdAt: now,
    expiresAt: new Date(now.getTime() + SESSION_HOURS * 60 * 60 * 1000),
    lastSeenAt: now,
  });
  await col(db).users.updateOne({ _id: user._id }, { $set: { lastLoginAt: now } });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
}

export interface SessionInfo {
  sessionId: string;
  user: UserDoc;
  site: SiteDoc | null;
}

/** The signed-in user and their current site, or null. Checked against the server on every request. */
export async function currentSession(db: Db): Promise<SessionInfo | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token || token.length > 200) return null;
  const id = digest(token);
  const session = await col(db).sessions.findOne({ _id: id });
  if (!session) return null;
  const now = Date.now();
  if (session.expiresAt.getTime() <= now || now - session.lastSeenAt.getTime() > IDLE_MS) {
    await col(db).sessions.deleteOne({ _id: id });
    return null;
  }
  if (now - session.lastSeenAt.getTime() > TOUCH_EVERY_MS) {
    await col(db).sessions.updateOne({ _id: id }, { $set: { lastSeenAt: new Date(now) } });
  }
  const user = await col(db).users.findOne({ _id: session.userId });
  if (!user || !user.active) return null;
  const site = await resolveSite(db, user, session.siteId);
  return { sessionId: id, user, site };
}

export async function setSessionSite(db: Db, sessionId: string, user: UserDoc, siteId: ObjectId): Promise<SiteDoc | null> {
  const site = await resolveSite(db, user, siteId);
  if (!site || !site._id.equals(siteId)) return null;
  await col(db).sessions.updateOne({ _id: sessionId }, { $set: { siteId } });
  return site;
}

export async function endSession(db: Db): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await col(db).sessions.deleteOne({ _id: digest(token) });
  jar.delete(COOKIE);
}

export async function endUserSessions(db: Db, userId: ObjectId, keepSessionId?: string): Promise<void> {
  await col(db).sessions.deleteMany(keepSessionId ? { userId, _id: { $ne: keepSessionId } } : { userId });
}
