/**
 * Accounts: asking for an account from the sign-in screen, approval and rejection by an
 * administrator, the guards around pending accounts, and re-running set-up without changes.
 */
import { ObjectId } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { col } from "@/db/collections";
import { migrate } from "@/db/migrate";
import { approveUser, countWaiting, rejectSignUp, resetPassword, signUp, updateUser } from "@/domain/users";
import { dropWorld, makeWorld, PASSWORD, rejects, type World } from "./helpers";

let w: World;
beforeAll(async () => {
  w = await makeWorld("users");
});
afterAll(async () => dropWorld(w));

const c = () => col(w.db);
const ask = (username: string, extra: Partial<Parameters<typeof signUp>[1]> = {}, address = "10.0.0.1") =>
  signUp(w.db, { name: "Nadia New", username, email: "nadia@example.com", siteId: w.site._id.toHexString(), password: PASSWORD, ...extra }, address);

describe("asking for an account", () => {
  it("creates a locked Viewer account at the chosen site, waiting for approval", async () => {
    await ask("nadia");
    const u = (await c().users.findOne({ username: "nadia" }))!;
    expect(u.pending).toBe(true);
    expect(u.active).toBe(false);
    expect(u.role).toBe("VIEWER");
    expect(u.allSites).toBe(false);
    expect(u.siteIds.map(String)).toEqual([String(w.site._id)]);
    expect(u.mustChangePassword).toBe(false);
    expect(await countWaiting(w.db)).toBe(1);
    expect(await c().audit.countDocuments({ action: "USER_SIGNED_UP", entityId: u._id })).toBe(1);
  });

  it("refuses a taken username, a weak password, a missing site or a bad email", async () => {
    await rejects(ask("nadia"), "DUPLICATE");
    await rejects(ask("admin"), "DUPLICATE");
    await rejects(ask("weak1", { password: "password" }), "WEAK_PASSWORD");
    await rejects(ask("nosite", { siteId: new ObjectId().toHexString() }), "BAD_SITE");
    await rejects(ask("bademail", { email: "not-an-email" }), "BAD_EMAIL");
    await rejects(ask("Bad Name!"), "BAD_USERNAME");
  });

  it("limits sign-ups from one address", async () => {
    for (let i = 0; i < 5; i++) await ask(`flood${i}`, {}, "10.9.9.9");
    await rejects(ask("flood5", {}, "10.9.9.9"), "TOO_MANY");
    for (let i = 0; i < 5; i++) {
      const u = (await c().users.findOne({ username: `flood${i}` }))!;
      await rejectSignUp(w.as.admin, u._id.toHexString());
    }
  });
});

describe("approving and rejecting", () => {
  it("only administrators approve, and a pending account cannot be edited or reset first", async () => {
    const u = (await c().users.findOne({ username: "nadia" }))!;
    await rejects(approveUser(w.as.supervisor, u._id.toHexString(), { role: "WAREHOUSE_OPERATOR" }), "FORBIDDEN");
    await rejects(updateUser(w.as.admin, u._id.toHexString(), { name: "X" }), "PENDING");
    await rejects(resetPassword(w.as.admin, u._id.toHexString(), PASSWORD), "PENDING");
    await rejects(approveUser(w.as.admin, u._id.toHexString(), { role: "NOPE" as never }), "BAD_ROLE");
    await rejects(approveUser(w.as.admin, u._id.toHexString(), { role: "WAREHOUSE_OPERATOR", siteIds: [], allSites: false }), "NO_SITES");
  });

  it("approval gives the chosen role and sites and lets them in; it cannot happen twice", async () => {
    const u = (await c().users.findOne({ username: "nadia" }))!;
    const approved = await approveUser(w.as.admin, u._id.toHexString(), { role: "WAREHOUSE_OPERATOR", siteIds: [w.site._id.toHexString()], allSites: false });
    expect(approved.pending).toBe(false);
    expect(approved.active).toBe(true);
    expect(approved.role).toBe("WAREHOUSE_OPERATOR");
    expect(await countWaiting(w.db)).toBe(0);
    await rejects(approveUser(w.as.admin, u._id.toHexString(), { role: "VIEWER" }), "NOT_PENDING");
    // An approved account is disabled, never deleted.
    await rejects(rejectSignUp(w.as.admin, u._id.toHexString()), "NOT_PENDING");
    expect(await c().audit.countDocuments({ action: "USER_APPROVED", entityId: u._id })).toBe(1);
  });

  it("rejecting removes the sign-up and frees the username", async () => {
    await ask("ronan");
    const u = (await c().users.findOne({ username: "ronan" }))!;
    await rejectSignUp(w.as.admin, u._id.toHexString());
    expect(await c().users.findOne({ username: "ronan" })).toBeNull();
    await ask("ronan");
    expect((await c().users.findOne({ username: "ronan" }))!.pending).toBe(true);
  });
});

describe("editing users", () => {
  it("a change of name keeps people signed in; a change of access signs them out", async () => {
    const u = (await c().users.findOne({ username: "nadia" }))!;
    const session = () => ({ _id: new ObjectId().toHexString().padEnd(64, "0"), userId: u._id, siteId: w.site._id, createdAt: new Date(), expiresAt: new Date(Date.now() + 3600_000), lastSeenAt: new Date() });
    await c().sessions.insertOne(session());
    await updateUser(w.as.admin, u._id.toHexString(), { name: "Nadia Newton", email: "nadia@example.com", siteIds: [w.site._id.toHexString()], allSites: false });
    expect(await c().sessions.countDocuments({ userId: u._id })).toBe(1);
    await updateUser(w.as.admin, u._id.toHexString(), { role: "QC_INSPECTOR" });
    expect(await c().sessions.countDocuments({ userId: u._id })).toBe(0);
  });
});

describe("set-up run again", () => {
  it("changes nothing when the collection rules already match, and re-applies changed rules", async () => {
    const again = await migrate(w.db);
    expect(again.created).toEqual([]);
    expect(again.updated).toEqual([]);
    await w.db.command({ collMod: "throttle", validator: {} });
    const fixed = await migrate(w.db);
    expect(fixed.updated).toEqual(["throttle"]);
  });
});
