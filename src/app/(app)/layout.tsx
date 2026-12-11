import { col } from "@/db/collections";
import { Nav, type NavItem } from "@/components/Nav";
import { can, ROLE_LABELS, type Permission } from "@/lib/auth/permissions";
import { pageCtx, userSites } from "@/lib/page";

export const dynamic = "force-dynamic";

const NAV: (NavItem & { perm?: Permission[] })[] = [
  { href: "/", label: "Dashboard", icon: "dashboard" },
  { href: "/orders", label: "Open orders", icon: "orders", perm: ["po.view"] },
  { href: "/receiving", label: "Receiving", icon: "receiving", perm: ["receive"] },
  { href: "/quality", label: "Quality", icon: "quality", perm: ["qc.inspect", "qc.release", "hold.manage"] },
  { href: "/inventory", label: "Inventory", icon: "inventory" },
  { href: "/tasks", label: "Tasks", icon: "tasks", perm: ["putaway", "pick", "move"] },
  { href: "/production", label: "Production", icon: "production", perm: ["production.plan", "production.execute", "production.verify"] },
  { href: "/outbound", label: "Outbound", icon: "outbound", perm: ["ship", "ship.approve"] },
  { href: "/trace", label: "Traceability", icon: "trace", perm: ["trace.view"] },
  { href: "/labels", label: "Labels", icon: "labels", perm: ["labels.print"] },
  { href: "/reports", label: "Reports", icon: "reports", perm: ["po.view"] },
  { href: "/admin", label: "Admin", icon: "admin", perm: ["master.manage", "users.manage", "spec.manage"] },
  { href: "/audit", label: "Audit log", icon: "audit", perm: ["audit.view"] },
  { href: "/m", label: "Scanner", icon: "scanner", perm: ["putaway", "pick", "move", "production.execute", "count", "qc.inspect"] },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await pageCtx();
  const sites = await userSites();
  const c = col(ctx.db);
  const [qcQueue, openTasks, signUps] = await Promise.all([
    c.inspections.countDocuments({ siteId: ctx.site._id, status: { $ne: "COMPLETED" } }),
    c.tasks.countDocuments({ siteId: ctx.site._id, status: { $in: ["OPEN", "IN_PROGRESS"] } }),
    // Sign-ups waiting for approval, shown on Admin to the people who can approve them.
    can(ctx.user.role, "users.manage") ? c.users.countDocuments({ pending: true }) : Promise.resolve(0),
  ]);
  const items = NAV.filter((n) => !n.perm || n.perm.some((p) => can(ctx.user.role, p))).map(({ perm: _p, ...n }) => {
    void _p;
    return { ...n, badge: n.href === "/quality" ? qcQueue : n.href === "/tasks" ? openTasks : n.href === "/admin" ? signUps || undefined : undefined };
  });
  return (
    <div className="min-h-screen">
      <Nav
        items={items}
        user={{ name: ctx.user.name, role: ROLE_LABELS[ctx.user.role] }}
        sites={sites.map((s) => ({ id: s._id.toHexString(), label: `${s.code} ${s.name}` }))}
        siteId={ctx.site._id.toHexString()}
        siteLabel={`${ctx.site.code} ${ctx.site.name}`}
      />
      <main className="px-4 py-5 sm:px-6 lg:ml-60 lg:px-8">
        <div className="mx-auto max-w-[1400px]">{children}</div>
      </main>
    </div>
  );
}
