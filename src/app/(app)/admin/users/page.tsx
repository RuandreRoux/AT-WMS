import { col } from "@/db/collections";
import { ROLES } from "@/db/types";
import { Action } from "@/components/forms";
import { Card, fmt, PageHeader, Pill, Table } from "@/components/ui";
import { ROLE_LABELS } from "@/lib/auth/permissions";
import { pageCtxWith } from "@/lib/page";
import { AdminTabs } from "../AdminTabs";

export const metadata = { title: "Users" };

export default async function Users() {
  const ctx = await pageCtxWith("users.manage");
  const c = col(ctx.db);
  const [users, sites] = await Promise.all([c.users.find({}, { projection: { passwordHash: 0 } }).sort({ active: -1, name: 1 }).toArray(), c.sites.find({ active: true }).sort({ code: 1 }).toArray()]);
  const roles = ROLES.filter((r) => r !== "ADMIN" || ctx.user.role === "ADMIN").map((r) => ({ value: r, label: ROLE_LABELS[r] }));
  const siteOpts = sites.map((s) => ({ value: s._id.toHexString(), label: `${s.code} ${s.name}` }));
  const siteName = (id: { toHexString(): string }) => sites.find((s) => s._id.toHexString() === id.toHexString())?.code ?? "?";
  return (
    <>
      <PageHeader
        title="Users"
        subtitle="Each person has one role and one or more sites. New users choose their own password at first sign-in."
        actions={
          <Action
            label="New user"
            className="btn btn-primary"
            url="/api/admin/users"
            fields={[
              { name: "username", label: "Username", type: "text", required: true, placeholder: "e.g. jsmith" },
              { name: "name", label: "Full name", type: "text", required: true },
              { name: "email", label: "Email", type: "email" },
              { name: "role", label: "Role", type: "select", required: true, options: roles },
              { name: "siteIds", label: "Sites", type: "multi", options: siteOpts, defaultValue: [ctx.site._id.toHexString()] },
              { name: "allSites", label: "All sites", type: "checkbox", defaultValue: false },
              { name: "password", label: "Temporary password", type: "password", required: true, help: "8+ characters with upper and lower case, a number and a symbol. They must change it at first sign-in." },
            ]}
            submitLabel="Create user"
            success="User {username} created"
          />
        }
      />
      <AdminTabs current="/admin/users" />
      <Card pad={false}>
        <Table head={["Name", "Username", "Role", "Sites", "Last sign-in", "Status", ""]}>
          {users.map((u) => (
            <tr key={u._id.toHexString()} className={u.active ? "" : "opacity-50"}>
              <td>
                {u.name}
                <div className="text-[11px] text-ink-600">{u.email}</div>
              </td>
              <td className="mono">{u.username}</td>
              <td>{ROLE_LABELS[u.role]}</td>
              <td className="text-[12px]">{u.allSites ? "All sites" : u.siteIds.map(siteName).join(", ")}</td>
              <td className="text-[12px]">{u.lastLoginAt ? fmt.dateTime(u.lastLoginAt, ctx.site.timezone) : "never"}</td>
              <td>
                <Pill value={u.active ? "ACTIVE" : "DISABLED"} tone={u.active ? "ok" : "muted"} />
                {u.mustChangePassword && <Pill value="NEW PASSWORD" tone="warn" />}
              </td>
              <td className="whitespace-nowrap">
                <Action
                  label="Edit"
                  className="btn btn-sm btn-ghost"
                  method="PATCH"
                  url={`/api/admin/users/${u._id}`}
                  title={`Edit ${u.username}`}
                  fields={[
                    { name: "name", label: "Full name", type: "text", required: true, defaultValue: u.name },
                    { name: "email", label: "Email", type: "email", defaultValue: u.email ?? "" },
                    { name: "role", label: "Role", type: "select", required: true, options: roles.some((r) => r.value === u.role) ? roles : [...roles, { value: u.role, label: ROLE_LABELS[u.role] }], defaultValue: u.role },
                    { name: "siteIds", label: "Sites", type: "multi", options: siteOpts, defaultValue: u.siteIds.map((x) => x.toHexString()) },
                    { name: "allSites", label: "All sites", type: "checkbox", defaultValue: u.allSites },
                    { name: "active", label: "Active (untick to disable sign-in)", type: "checkbox", defaultValue: u.active },
                  ]}
                />
                <Action
                  label="Reset password"
                  className="btn btn-sm btn-ghost"
                  url={`/api/admin/users/${u._id}/password`}
                  intro="They will be signed out everywhere and must choose a new password at next sign-in."
                  fields={[{ name: "password", label: "Temporary password", type: "password", required: true }]}
                  submitLabel="Reset"
                />
              </td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
