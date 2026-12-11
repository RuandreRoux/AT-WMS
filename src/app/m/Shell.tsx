"use client";

import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { Verdict } from "./Verdict";
import type { Shown } from "./useFeedback";

/** Common frame for a scanner screen: title, step hint, the result panel, then the body. */
export function Screen({ title, step, shown, onDismiss, children, back = "/m" }: { title: string; step?: string; shown?: Shown | null; onDismiss?: () => void; children: ReactNode; back?: string }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Link href={back} className="btn btn-ghost h-10 w-10 justify-center p-0" aria-label="Back">
          <ChevronLeft size={20} />
        </Link>
        <div>
          <h1 className="font-display text-[20px] font-extrabold leading-tight text-ink-900">{title}</h1>
          {step && <div className="text-[13px] font-semibold text-brand">{step}</div>}
        </div>
      </div>
      {shown && (
        <Verdict tone={shown.tone} title={shown.title} onDismiss={onDismiss}>
          {shown.lines.map((l, i) => (
            <p key={i}>{l}</p>
          ))}
        </Verdict>
      )}
      {children}
    </div>
  );
}

export function Field({ label, value, mono }: { label: string; value: ReactNode; mono?: boolean }) {
  return (
    <div className="flex justify-between gap-3 border-b border-ink-100 py-1.5 text-[15px] last:border-0">
      <span className="text-ink-600">{label}</span>
      <span className={`text-right font-semibold text-ink-900 ${mono ? "mono" : ""}`}>{value}</span>
    </div>
  );
}
