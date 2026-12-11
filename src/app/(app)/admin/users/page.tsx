import { col } from "@/db/collections";
import { ROLES } from "@/db/types";
import { fmt, PageHeader } from "@/components/ui";
import { ROLE_LABELS } from "@/lib/auth/permissions";
import { pageCtxWith } from "@/lib/page";
import { AdminTabs } from "../AdminTabs";
import { UsersAdmin, type Account } from "./UsersAdmin";

export const metadata = { title: "Users" };

export default async function Users() {
  const ctx = await pageCtxWith("users.manage");
  const c = col(ctx.db);
  const [users, sites] = await Promise.all([
    c.users.find({}, { projection: { passwordHash: 0 } }).sort({ pending: -1, active: -1, name: 1 }).toArray(),
    c.sites.find({ active: true }).sort({ code: 1 }).toArray(),
  ]);
  const tz = ctx.site.timezone;
  const siteCode = (id: { toHexString(): string }) => sites.find((s) => s._id.toHexString() === id.toHexString())?.code ?? "?";
  const accounts: Account[] = users.map((u) => ({
    id: u._id.toHexString(),
    username: u.username,
    name: u.name,
    email: u.email ?? null,
    role: u.role,
    roleLabel: ROLE_LABELS[u.role],
    siteIds: u.siteIds.map((s) => s.toHexString()),
    allSites: u.allSites,
    sitesText: u.allSites ? "All sites" : u.siteIds.map(siteCode).join(", ") || "No site",
    active: u.active,
    pending: !!u.pending,
    mustChangePassword: u.mustChangePassword,
    createdText: fmt.dateTime(u.createdAt, tz),
    lastLoginText: u.lastLoginAt ? fmt.dateTime(u.lastLoginAt, tz) : "Never",
  }));
  const roles = ROLES.filter((r) => r !== "ADMIN" || ctx.user.role === "ADMIN").map((r) => ({ value: r, label: ROLE_LABELS[r] }));
  return (
    <>
      <PageHeader title="Users" subtitle="Each person has one role and one or more sites. Only administrators can manage users." />
      <AdminTabs current="/admin/users" />
      <UsersAdmin
        accounts={accounts}
        roles={roles}
        sites={sites.map((s) => ({ value: s._id.toHexString(), label: `${s.code} ${s.name}` }))}
        meId={ctx.user._id.toHexString()}
        defaultSiteId={ctx.site._id.toHexString()}
      />
    </>
  );
}
