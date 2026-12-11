import Link from "next/link";
import { Home } from "lucide-react";
import { pageCtx } from "@/lib/page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Scanner" };
export const viewport = { width: "device-width", initialScale: 1, maximumScale: 1, themeColor: "#006838" };

export default async function ScannerLayout({ children }: { children: React.ReactNode }) {
  const ctx = await pageCtx();
  return (
    <div className="min-h-screen bg-ink-50">
      <header className="sticky top-0 z-20 flex items-center justify-between bg-brand px-3 py-2 text-white">
        <Link href="/m" className="flex items-center gap-2 font-display text-[16px] font-extrabold">
          <Home size={20} /> AT-WMS
        </Link>
        <div className="text-right text-[12px] leading-tight">
          <div className="font-bold">{ctx.site.code}</div>
          <div className="opacity-80">{ctx.user.name}</div>
        </div>
      </header>
      <main className="mx-auto max-w-xl p-3">{children}</main>
    </div>
  );
}
