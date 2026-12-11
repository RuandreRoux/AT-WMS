import { ObjectId, type Db } from "mongodb";
import { col } from "@/db/collections";
import { ROLES, type Role, type UserDoc } from "@/db/types";
import { hashPassword, passwordProblem, usernameProblem, verifyPassword } from "@/lib/auth/passwords";
import { audit, DomainError, notFound, requirePerm, type Ctx } from "./context";

export interface UserInput {
  username: string;
  name: string;
  email?: string | null;
  role: Role;
  siteIds?: string[];
  allSites?: boolean;
  defaultSiteId?: string | null;
  password: string;
  mustChangePassword?: boolean;
}

const ids = (list: string[] | undefined) => (list ?? []).filter((s) => ObjectId.isValid(s)).map((s) => new ObjectId(s));

/** Public view of a user: never includes the password hash. */
export function publicUser(u: UserDoc) {
  const { passwordHash: _omit, ...rest } = u;
  void _omit;
  return rest;
}

async function insertUser(db: Db, input: UserInput): Promise<UserDoc> {
  const username = input.username.trim().toLowerCase();
  const uProblem = usernameProblem(username);
  if (uProblem) throw new DomainError("BAD_USERNAME", uProblem);
  const pProblem = passwordProblem(input.password);
  if (pProblem) throw new DomainError("WEAK_PASSWORD", pProblem);
  if (!ROLES.includes(input.role)) throw new DomainError("BAD_ROLE", "Choose a role");
  if (!input.name?.trim()) throw new DomainError("BAD_NAME", "Enter the person's name");
  const siteIds = ids(input.siteIds);
  const allSites = input.allSites ?? input.role === "ADMIN";
  if (!allSites && !siteIds.length) throw new DomainError("NO_SITES", "Give the user at least one site");
  const now = new Date();
  const doc: UserDoc = {
    _id: new ObjectId(),
    username,
    name: input.name.trim(),
    email: input.email?.trim() || null,
    role: input.role,
    siteIds,
    allSites,
    defaultSiteId: input.defaultSiteId && ObjectId.isValid(input.defaultSiteId) ? new ObjectId(input.defaultSiteId) : (siteIds[0] ?? null),
    passwordHash: await hashPassword(input.password),
    mustChangePassword: input.mustChangePassword ?? true,
    active: true,
    pending: false,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: null,
  };
  try {
    await col(db).users.insertOne(doc);
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new DomainError("DUPLICATE", `The username ${username} is taken`, 409);
    throw err;
  }
  return doc;
}

export async function createUser(ctx: Ctx, input: UserInput): Promise<UserDoc> {
  requirePerm(ctx, "users.manage");
  if (input.role === "ADMIN" && ctx.user.role !== "ADMIN") throw new DomainError("FORBIDDEN", "Only an administrator can create administrators", 403);
  const doc = await insertUser(ctx.db, input);
  await audit(ctx, { siteId: null, action: "USER_CREATED", entityType: "USER", entityId: doc._id, entityCode: doc.username, after: { role: doc.role, allSites: doc.allSites, sites: doc.siteIds.length } });
  return doc;
}

/**
 * Creates the first administrator. Refused once any active administrator exists, so it cannot
 * be used to take over an installation that is already set up.
 */
export async function bootstrapAdmin(db: Db, input: { username: string; name: string; password: string; email?: string | null }): Promise<UserDoc> {
  if (await col(db).users.findOne({ role: "ADMIN", active: true })) {
    throw new DomainError("ALREADY_SET_UP", "An administrator already exists. Sign in and add users from Admin › Users.", 409);
  }
  const doc = await insertUser(db, { ...input, role: "ADMIN", allSites: true, mustChangePassword: false });
  await col(db).audit.insertOne({ _id: new ObjectId(), siteId: null, action: "ADMIN_BOOTSTRAPPED", entityType: "USER", entityId: doc._id, entityCode: doc.username, userId: doc._id, userName: doc.name, at: new Date() });
  return doc;
}

export interface UserPatch {
  name?: string;
  email?: string | null;
  role?: Role;
  siteIds?: string[];
  allSites?: boolean;
  defaultSiteId?: string | null;
  active?: boolean;
}

export async function updateUser(ctx: Ctx, id: string, patch: UserPatch): Promise<void> {
  requirePerm(ctx, "users.manage");
  if (!ObjectId.isValid(id)) throw notFound("User");
  const c = col(ctx.db);
  const user = await c.users.findOne({ _id: new ObjectId(id) });
  if (!user) throw notFound("User");
  if ((user.role === "ADMIN" || patch.role === "ADMIN") && ctx.user.role !== "ADMIN") {
    throw new DomainError("FORBIDDEN", "Only an administrator can change administrators", 403);
  }
  if (user._id.equals(ctx.user._id) && (patch.active === false || (patch.role && patch.role !== user.role))) {
    throw new DomainError("SELF_LOCKOUT", "You cannot deactivate yourself or change your own role");
  }
  const set: Partial<UserDoc> = { updatedAt: new Date() };
  if (patch.name !== undefined) set.name = patch.name.trim();
  if (patch.email !== undefined) set.email = patch.email?.trim() || null;
  if (patch.role !== undefined) {
    if (!ROLES.includes(patch.role)) throw new DomainError("BAD_ROLE", "Choose a role");
    set.role = patch.role;
  }
  if (patch.siteIds !== undefined) set.siteIds = ids(patch.siteIds);
  if (patch.allSites !== undefined) set.allSites = patch.allSites;
  if (patch.defaultSiteId !== undefined) set.defaultSiteId = patch.defaultSiteId && ObjectId.isValid(patch.defaultSiteId) ? new ObjectId(patch.defaultSiteId) : null;
  if (patch.active !== undefined) set.active = patch.active;
  const allSites = set.allSites ?? user.allSites;
  const siteIds = set.siteIds ?? user.siteIds;
  if (!allSites && !siteIds.length) throw new DomainError("NO_SITES", "Give the user at least one site");
  if (user.role === "ADMIN" && (set.active === false || (set.role && set.role !== "ADMIN"))) {
    const admins = await c.users.countDocuments({ role: "ADMIN", active: true });
    if (admins <= 1) throw new DomainError("LAST_ADMIN", "This is the last active administrator");
  }
  await c.users.updateOne({ _id: user._id }, { $set: set });
  if (set.active === false || set.role || set.siteIds || set.allSites !== undefined) {
    await c.sessions.deleteMany({ userId: user._id });
  }
  await audit(ctx, {
    siteId: null,
    action: "USER_UPDATED",
    entityType: "USER",
    entityId: user._id,
    entityCode: user.username,
    before: { role: user.role, active: user.active, allSites: user.allSites, sites: user.siteIds.length },
    after: { role: set.role ?? user.role, active: set.active ?? user.active, allSites, sites: siteIds.length },
  });
}

export async function resetPassword(ctx: Ctx, id: string, password: string): Promise<void> {
  requirePerm(ctx, "users.manage");
  if (!ObjectId.isValid(id)) throw notFound("User");
  const c = col(ctx.db);
  const user = await c.users.findOne({ _id: new ObjectId(id) });
  if (!user) throw notFound("User");
  if (user.role === "ADMIN" && ctx.user.role !== "ADMIN") throw new DomainError("FORBIDDEN", "Only an administrator can reset an administrator's password", 403);
  const problem = passwordProblem(password);
  if (problem) throw new DomainError("WEAK_PASSWORD", problem);
  await c.users.updateOne({ _id: user._id }, { $set: { passwordHash: await hashPassword(password), mustChangePassword: true, updatedAt: new Date() } });
  await c.sessions.deleteMany({ userId: user._id });
  await audit(ctx, { siteId: null, action: "PASSWORD_RESET", entityType: "USER", entityId: user._id, entityCode: user.username });
}

export async function changeOwnPassword(ctx: Ctx, sessionId: string, current: string, next: string): Promise<void> {
  const c = col(ctx.db);
  const user = await c.users.findOne({ _id: ctx.user._id });
  if (!user || !(await verifyPassword(current, user.passwordHash))) throw new DomainError("BAD_PASSWORD", "Your current password is not right", 403);
  if (current === next) throw new DomainError("SAME_PASSWORD", "Choose a new password that is different from the current one");
  const problem = passwordProblem(next);
  if (problem) throw new DomainError("WEAK_PASSWORD", problem);
  await c.users.updateOne({ _id: user._id }, { $set: { passwordHash: await hashPassword(next), mustChangePassword: false, updatedAt: new Date() } });
  await c.sessions.deleteMany({ userId: user._id, _id: { $ne: sessionId } });
  await audit(ctx, { siteId: null, action: "PASSWORD_CHANGED", entityType: "USER", entityId: user._id, entityCode: user.username });
}
