import { ObjectId, type Db } from "mongodb";
import { col } from "@/db/collections";
import { ROLES, type Role, type UserDoc } from "@/db/types";
import { hashPassword, passwordProblem, usernameProblem, verifyPassword } from "@/lib/auth/passwords";
import { blocked, bump } from "@/lib/auth/sessions";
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
  if (user.pending) throw new DomainError("PENDING", "Approve or reject the sign-up first");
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
  // Losing access signs the person out at once; a change of name or email does not.
  const key = (list: ObjectId[]) => list.map((x) => x.toHexString()).sort().join(",");
  const accessChanged =
    set.active === false ||
    (set.role !== undefined && set.role !== user.role) ||
    allSites !== user.allSites ||
    (!allSites && key(siteIds) !== key(user.siteIds));
  if (accessChanged) await c.sessions.deleteMany({ userId: user._id });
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

// ---------------------------------------------------------------- signing up

const MAX_SIGNUPS_PER_ADDRESS = 5;
const MAX_WAITING = 50;

export interface SignUpInput {
  name: string;
  username: string;
  email?: string | null;
  siteId: string;
  password: string;
}

/**
 * Someone asks for an account from the sign-in screen. It cannot sign in or do anything until an
 * administrator approves it, and it is always a Viewer: the role is never taken from the request.
 * The administrator chooses the real role and sites when approving.
 */
export async function signUp(db: Db, input: SignUpInput, address: string): Promise<void> {
  const c = col(db);
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 120) throw new DomainError("BAD_NAME", "Enter your full name");
  const username = typeof input.username === "string" ? input.username.trim().toLowerCase() : "";
  const uProblem = usernameProblem(username);
  if (uProblem) throw new DomainError("BAD_USERNAME", uProblem);
  const pProblem = passwordProblem(input.password);
  if (pProblem) throw new DomainError("WEAK_PASSWORD", pProblem);
  const email = typeof input.email === "string" && input.email.trim() ? input.email.trim().slice(0, 200) : null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new DomainError("BAD_EMAIL", "Enter a valid email address, or leave it empty");
  const site = ObjectId.isValid(input.siteId) ? await c.sites.findOne({ _id: new ObjectId(input.siteId), active: true }) : null;
  if (!site) throw new DomainError("BAD_SITE", "Choose the site you work at");

  if (await blocked(db, `signup:${address}`, MAX_SIGNUPS_PER_ADDRESS)) {
    throw new DomainError("TOO_MANY", "Too many sign-ups from here. Please wait 15 minutes and try again.", 429);
  }
  if ((await c.users.countDocuments({ pending: true })) >= MAX_WAITING) {
    throw new DomainError("TOO_MANY", "Too many accounts are waiting for approval. Please ask your administrator to approve them first.", 429);
  }
  await bump(db, `signup:${address}`);

  const now = new Date();
  const doc: UserDoc = {
    _id: new ObjectId(),
    username,
    name,
    email,
    role: "VIEWER",
    siteIds: [site._id],
    allSites: false,
    defaultSiteId: site._id,
    passwordHash: await hashPassword(input.password),
    // They chose this password themselves, so there is nothing to replace at first sign-in.
    mustChangePassword: false,
    active: false,
    pending: true,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: null,
  };
  try {
    await c.users.insertOne(doc);
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new DomainError("DUPLICATE", "That username is already taken. Please choose another.", 409);
    throw err;
  }
  await c.audit.insertOne({ _id: new ObjectId(), siteId: site._id, action: "USER_SIGNED_UP", entityType: "USER", entityId: doc._id, entityCode: username, userId: doc._id, userName: name, ip: address, at: now });
}

export interface ApproveInput {
  role: Role;
  siteIds?: string[];
  allSites?: boolean;
}

/** An administrator lets a signed-up person in, with the role and sites they should have. */
export async function approveUser(ctx: Ctx, id: string, input: ApproveInput): Promise<UserDoc> {
  requirePerm(ctx, "users.manage");
  if (!ObjectId.isValid(id)) throw notFound("User");
  const c = col(ctx.db);
  const user = await c.users.findOne({ _id: new ObjectId(id) });
  if (!user) throw notFound("User");
  if (!user.pending) throw new DomainError("NOT_PENDING", "That account is not waiting for approval");
  if (!ROLES.includes(input.role)) throw new DomainError("BAD_ROLE", "Choose a role");
  if (input.role === "ADMIN" && ctx.user.role !== "ADMIN") throw new DomainError("FORBIDDEN", "Only an administrator can create administrators", 403);
  const allSites = input.allSites ?? input.role === "ADMIN";
  const siteIds = input.siteIds !== undefined ? ids(input.siteIds) : user.siteIds;
  if (!allSites && !siteIds.length) throw new DomainError("NO_SITES", "Give the user at least one site");
  const set: Partial<UserDoc> = {
    role: input.role,
    siteIds,
    allSites,
    defaultSiteId: siteIds.some((s) => user.defaultSiteId && s.equals(user.defaultSiteId)) ? user.defaultSiteId : (siteIds[0] ?? null),
    active: true,
    pending: false,
    updatedAt: new Date(),
  };
  // Only one approval wins if two administrators click at the same time.
  const updated = await c.users.findOneAndUpdate({ _id: user._id, pending: true }, { $set: set }, { returnDocument: "after" });
  if (!updated) throw new DomainError("NOT_PENDING", "That account is not waiting for approval");
  await audit(ctx, { siteId: null, action: "USER_APPROVED", entityType: "USER", entityId: user._id, entityCode: user.username, after: { role: input.role, allSites, sites: siteIds.length } });
  return updated;
}

/** Rejecting a sign-up removes it, which also frees the username. Approved accounts are disabled, never deleted. */
export async function rejectSignUp(ctx: Ctx, id: string): Promise<void> {
  requirePerm(ctx, "users.manage");
  if (!ObjectId.isValid(id)) throw notFound("User");
  const c = col(ctx.db);
  const user = await c.users.findOneAndDelete({ _id: new ObjectId(id), pending: true });
  if (!user) throw new DomainError("NOT_PENDING", "That account is not waiting for approval");
  await audit(ctx, { siteId: null, action: "USER_REJECTED", entityType: "USER", entityId: user._id, entityCode: user.username });
}

export const countWaiting = (db: Db) => col(db).users.countDocuments({ pending: true });

export async function resetPassword(ctx: Ctx, id: string, password: string): Promise<void> {
  requirePerm(ctx, "users.manage");
  if (!ObjectId.isValid(id)) throw notFound("User");
  const c = col(ctx.db);
  const user = await c.users.findOne({ _id: new ObjectId(id) });
  if (!user) throw notFound("User");
  if (user.pending) throw new DomainError("PENDING", "Approve or reject the sign-up first");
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
