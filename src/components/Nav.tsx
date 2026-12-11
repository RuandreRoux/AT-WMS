"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Boxes,
  ClipboardCheck,
  ClipboardList,
  Factory,
  FileBarChart,
  FlaskConical,
  GitBranch,
  LayoutDashboard,
  LogOut,
  Menu,
  PackageOpen,
  Printer,
  ScanLine,
  ScrollText,
  Settings,
  Ship,
  Truck,
  X,
} from "lucide-react";
import { api } from "@/lib/client";

const ICONS = {
  dashboard: LayoutDashboard,
  orders: Ship,
  receiving: PackageOpen,
  quality: FlaskConical,
  inventory: Boxes,
  tasks: ClipboardList,
  production: Factory,
  outbound: Truck,
  trace: GitBranch,
  labels: Printer,
  reports: FileBarChart,
  admin: Settings,
  audit: ScrollText,
  scanner: ScanLine,
  counts: ClipboardCheck,
};
export type NavIcon = keyof typeof ICONS;
export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
  badge?: number;
}

export function Nav({ items, user, sites, siteId, siteLabel }: { items: NavItem[]; user: { name: string; role: string }; sites: { id: string; label: string }[]; siteId: string; siteLabel: string }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const active = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));

  const switchSite = async (id: string) => {
    await api("/api/session/site", { method: "PUT", json: { siteId: id } });
    router.refresh();
  };
  const signOut = async () => {
    await api("/api/session", { method: "DELETE" }).catch(() => {});
    window.location.href = "/login";
  };

  const list = (
    <nav className="flex flex-col gap-0.5">
      {items.map((it) => {
        const Icon = ICONS[it.icon];
        return (
          <Link key={it.href} href={it.href} className="nav-link" aria-current={active(it.href) ? "page" : undefined} onClick={() => setOpen(false)}>
            <Icon size={17} />
            <span className="flex-1">{it.label}</span>
            {!!it.badge && <span className="rounded-full bg-warn px-1.5 text-[11px] font-bold text-white">{it.badge}</span>}
          </Link>
        );
      })}
    </nav>
  );

  const siteBox = (
    <label className="block">
      <span className="caps mb-1 block">Site</span>
      {sites.length > 1 ? (
        <select className="input" value={siteId} onChange={(e) => void switchSite(e.target.value)}>
          {sites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      ) : (
        <div className="font-display text-[13px] font-semibold text-ink-900">{siteLabel}</div>
      )}
    </label>
  );

  const userBox = (
    <div className="border-t border-ink-100 pt-3">
      <div className="text-[13px] font-semibold text-ink-900">{user.name}</div>
      <div className="text-[12px] text-ink-600">{user.role}</div>
      <div className="mt-2 flex gap-2">
        <Link href="/password" className="btn btn-ghost btn-sm">
          Password
        </Link>
        <button className="btn btn-ghost btn-sm" onClick={signOut}>
          <LogOut size={14} /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-60 flex-col gap-4 overflow-y-auto border-r border-ink-100 bg-white px-3 py-4 lg:flex">
        <Link href="/" className="flex items-center gap-2 px-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.png" alt="" width={28} height={28} />
          <span className="font-display text-[16px] font-bold text-brand">AT-WMS</span>
        </Link>
        <div className="px-1">{siteBox}</div>
        {list}
        <div className="mt-auto px-1">{userBox}</div>
      </aside>
      {/* Mobile top bar */}
      <header className="no-print sticky top-0 z-30 flex h-12 items-center justify-between border-b border-ink-100 bg-white px-3 lg:hidden">
        <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setOpen(true)} aria-label="Menu">
          <Menu size={18} />
        </button>
        <span className="font-display text-[14px] font-bold text-brand">AT-WMS · {siteLabel}</span>
        <Link href="/m" className="btn btn-primary btn-sm" aria-label="Scanner">
          <ScanLine size={16} />
        </Link>
      </header>
      {open && (
        <div className="fixed inset-0 z-40 bg-ink-900/40 lg:hidden" onClick={() => setOpen(false)}>
          <div className="flex h-full w-72 flex-col gap-4 overflow-y-auto bg-white px-3 py-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-1">
              <span className="font-display text-[16px] font-bold text-brand">AT-WMS</span>
              <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setOpen(false)} aria-label="Close menu">
                <X size={16} />
              </button>
            </div>
            <div className="px-1">{siteBox}</div>
            {list}
            <div className="mt-auto px-1">{userBox}</div>
          </div>
        </div>
      )}
    </>
  );
}
