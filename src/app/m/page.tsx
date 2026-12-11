import Link from "next/link";
import { ArrowRightLeft, Boxes, ClipboardCheck, Factory, Hand, Monitor, PackageCheck, PackageOpen, ShieldCheck } from "lucide-react";
import { col } from "@/db/collections";
import { can, type Permission } from "@/lib/auth/permissions";
import { pageCtx } from "@/lib/page";

const TILES: { href: string; label: string; sub: string; icon: typeof Boxes; perm?: Permission[]; tone?: string }[] = [
  { href: "/m/status", label: "Status check", sub: "Scan anything: released?", icon: ShieldCheck, tone: "bg-brand text-white" },
  { href: "/m/putaway", label: "Put away", sub: "Directed to a valid location", icon: PackageCheck, perm: ["putaway"] },
  { href: "/m/pick", label: "Pick", sub: "Tasks for production and dispatch", icon: Hand, perm: ["pick"] },
  { href: "/m/consume", label: "Add to tank", sub: "Scan materials into a batch", icon: Factory, perm: ["production.execute"] },
  { href: "/m/move", label: "Move", sub: "LPN to another location", icon: ArrowRightLeft, perm: ["move"] },
  { href: "/m/count", label: "Count", sub: "Blind cycle counts", icon: ClipboardCheck, perm: ["count"] },
  { href: "/m/lpn", label: "LPN lookup", sub: "Where is it, what is it", icon: Boxes },
  { href: "/receiving", label: "Receive", sub: "Goods in against a PO", icon: PackageOpen, perm: ["receive"] },
];

export default async function ScannerHome() {
  const ctx = await pageCtx();
  const c = col(ctx.db);
  const [putaway, picks] = await Promise.all([
    c.tasks.countDocuments({ siteId: ctx.site._id, type: "PUTAWAY", status: { $in: ["OPEN", "IN_PROGRESS"] } }),
    c.tasks.countDocuments({ siteId: ctx.site._id, type: "PICK", status: { $in: ["OPEN", "IN_PROGRESS"] } }),
  ]);
  const badge: Record<string, number> = { "/m/putaway": putaway, "/m/pick": picks };
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        {TILES.filter((t) => !t.perm || t.perm.some((p) => can(ctx.user.role, p))).map((t) => (
          <Link key={t.href} href={t.href} className={`relative flex min-h-28 flex-col justify-between rounded-xl border border-ink-200 p-3 shadow-sm active:scale-[0.98] ${t.tone ?? "bg-white text-ink-900"}`}>
            <t.icon size={28} />
            <div>
              <div className="font-display text-[17px] font-extrabold">{t.label}</div>
              <div className="text-[12px] opacity-75">{t.sub}</div>
            </div>
            {badge[t.href] ? <span className="absolute right-3 top-3 rounded-full bg-danger px-2 py-0.5 text-[12px] font-bold text-white">{badge[t.href]}</span> : null}
          </Link>
        ))}
      </div>
      <Link href="/" className="btn btn-ghost mt-4 w-full justify-center">
        <Monitor size={16} /> Desktop
      </Link>
    </>
  );
}
