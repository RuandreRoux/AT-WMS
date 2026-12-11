import { ObjectId, type Db } from "mongodb";
import type { SiteDoc, UserDoc } from "@/db/types";
import type { Ctx } from "./context";

/** The user recorded on work the system does by itself (nightly jobs, seeding). */
export const SYSTEM_USER_ID = new ObjectId("000000000000000000000000");

export const SYSTEM_USER: UserDoc = {
  _id: SYSTEM_USER_ID,
  username: "system",
  name: "System",
  email: null,
  role: "ADMIN",
  siteIds: [],
  allSites: true,
  defaultSiteId: null,
  passwordHash: "scrypt$disabled",
  mustChangePassword: false,
  active: true,
  createdAt: new Date(0),
  updatedAt: new Date(0),
  lastLoginAt: null,
};

export function systemCtx(db: Db, site: SiteDoc): Ctx {
  return { db, site, user: SYSTEM_USER, ip: null };
}
