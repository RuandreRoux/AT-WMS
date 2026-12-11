"use client";

import { CheckCircle2, Info, OctagonX, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

export type Tone = "ok" | "wait" | "block" | "info";

/** Full-width coloured result: green go, amber wait, red stop. Readable at arm's length. */
export function Verdict({ tone, title, children, onDismiss }: { tone: Tone; title: string; children?: ReactNode; onDismiss?: () => void }) {
  const cls = tone === "ok" ? "scan-ok" : tone === "wait" ? "scan-warn" : tone === "block" ? "scan-block" : "bg-ink-50 text-ink-900 border border-ink-200";
  const Icon = tone === "ok" ? CheckCircle2 : tone === "wait" ? TriangleAlert : tone === "block" ? OctagonX : Info;
  return (
    <div className={`flash-in rounded-xl p-5 ${cls}`} role={tone === "block" ? "alert" : "status"} onClick={onDismiss}>
      <div className="flex items-center gap-3">
        <Icon size={40} strokeWidth={2.5} />
        <div className="font-display text-[26px] font-extrabold leading-tight">{title}</div>
      </div>
      {children && <div className="mt-3 text-[16px] leading-snug">{children}</div>}
    </div>
  );
}
