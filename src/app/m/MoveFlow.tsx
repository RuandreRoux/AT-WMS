"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import type { ScanResult } from "@/domain/scan";
import { ScanInput } from "./ScanInput";
import { Field, Screen } from "./Shell";
import { useFeedback } from "./useFeedback";

interface Suggestion {
  code: string;
  name: string;
  type: string;
}

/** Scan LPN, then scan the destination. Putaway mode shows directed locations first. */
export function MoveFlow({ mode }: { mode: "putaway" | "move" }) {
  const fb = useFeedback();
  const [lpn, setLpn] = useState<NonNullable<ScanResult["lpn"]> | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [busy, setBusy] = useState(false);

  async function scanLpn(code: string) {
    setBusy(true);
    try {
      const r = await api<ScanResult>(`/api/scan/resolve?code=${encodeURIComponent(code)}`);
      if (r.kind !== "LPN" || !r.lpn) throw new Error(`${code} is not an LPN. Scan the LPN label first.`);
      setLpn(r.lpn);
      fb.info(r.lpn.code, `${r.lpn.itemName}, ${r.lpn.qty} ${r.lpn.uom}`, `QC: ${r.lpn.qcStatus}. Now at ${r.lpn.locationCode}.`);
      const s = await api<{ suggestions: Suggestion[] }>(`/api/lpns/${encodeURIComponent(r.lpn.code)}/suggest`).catch(() => ({ suggestions: [] }));
      setSuggestions(s.suggestions);
    } catch (e) {
      fb.fail(e);
    }
    setBusy(false);
  }

  async function scanLocation(code: string) {
    if (!lpn) return;
    if (code === lpn.code) return; // double scan of the same label
    setBusy(true);
    try {
      const r = await api<{ code: string; locationCode: string; status: string; warnings: string[] }>("/api/lpns/move", { json: { lpnCode: lpn.code, toLocationCode: code } });
      fb.ok(`${mode === "putaway" ? "PUT AWAY" : "MOVED"} TO ${r.locationCode}`, `${r.code} is now at ${r.locationCode}.`, ...r.warnings);
      setLpn(null);
      setSuggestions([]);
    } catch (e) {
      fb.fail(e);
    }
    setBusy(false);
  }

  return (
    <Screen title={mode === "putaway" ? "Put away" : "Move"} step={lpn ? "Step 2: scan the destination location" : "Step 1: scan the LPN"} shown={fb.shown}>
      {!lpn ? (
        <ScanInput key="lpn" onScan={scanLpn} busy={busy} placeholder="Scan LPN" />
      ) : (
        <>
          <div className="card p-3">
            <Field label="LPN" value={lpn.code} mono />
            <Field label="Item" value={lpn.itemName} />
            <Field label="Batch" value={lpn.lotCode} mono />
            <Field label="Qty" value={`${lpn.qty} ${lpn.uom}`} />
            <Field label="QC" value={lpn.qcStatus} />
            <Field label="From" value={lpn.locationCode} mono />
          </div>
          {suggestions.length > 0 && (
            <div className="card p-3">
              <div className="caps mb-2">{mode === "putaway" ? "Go to" : "Suggested"}</div>
              <ul className="space-y-1">
                {suggestions.map((s, i) => (
                  <li key={s.code} className={`flex items-center justify-between rounded-lg px-3 py-2 ${i === 0 ? "bg-brand-50 ring-2 ring-brand" : "bg-ink-50"}`}>
                    <span className="mono text-[18px] font-bold">{s.code}</span>
                    <span className="text-[12px] text-ink-600">{s.type.replace(/_/g, " ")}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <ScanInput key="loc" onScan={scanLocation} busy={busy} placeholder="Scan location" />
          <button
            className="btn btn-ghost w-full justify-center"
            onClick={() => {
              setLpn(null);
              setSuggestions([]);
              fb.clear();
            }}
          >
            Cancel, scan another LPN
          </button>
        </>
      )}
    </Screen>
  );
}
