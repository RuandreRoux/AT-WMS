"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { SpecParameter } from "@/db/types";
import { limitsFor } from "@/domain/qc-rules";
import { api } from "@/lib/client";

type Row = { code: string; name: string; unit: string; kind: SpecParameter["kind"]; target: string; tolerancePct: string; lower: string; upper: string; expectedText: string };
const toRow = (p: SpecParameter): Row => ({
  code: p.code,
  name: p.name,
  unit: p.unit,
  kind: p.kind,
  target: p.target?.toString() ?? "",
  tolerancePct: p.tolerancePct?.toString() ?? "",
  lower: p.lower?.toString() ?? "",
  upper: p.upper?.toString() ?? "",
  expectedText: p.expectedText ?? "",
});
const n = (s: string) => (s.trim() === "" ? null : Number(s));

export function SpecEditor({ itemId, initial, defaultTolerancePct, notes: initialNotes, editable }: { itemId: string; initial: SpecParameter[]; defaultTolerancePct: number; notes: string; editable: boolean }) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(initial.map(toRow));
  const [tol, setTol] = useState(String(defaultTolerancePct));
  const [notes, setNotes] = useState(initialNotes);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, k) => (k === i ? { ...x, ...patch } : x)));

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/specs", {
        json: {
          itemId,
          defaultTolerancePct: Number(tol),
          notes: notes || null,
          parameters: rows.map((r) => ({
            code: r.code.trim().toUpperCase(),
            name: r.name.trim(),
            unit: r.unit.trim(),
            kind: r.kind,
            target: r.kind === "NUMERIC" ? n(r.target) : null,
            tolerancePct: r.kind === "NUMERIC" ? n(r.tolerancePct) : null,
            lower: r.kind === "TEXT" ? null : n(r.lower),
            upper: r.kind === "TEXT" ? null : n(r.upper),
            expectedText: r.kind === "TEXT" ? r.expectedText.trim() : null,
          })),
        },
      });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
    }
    setBusy(false);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        <label className="block w-44">
          <span className="caps mb-1 block">Default tolerance ±%</span>
          <input className="input" type="number" min={0} max={100} step="any" disabled={!editable} value={tol} onChange={(e) => setTol(e.target.value)} />
        </label>
        <label className="block min-w-64 flex-1">
          <span className="caps mb-1 block">Notes</span>
          <input className="input" disabled={!editable} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
      </div>
      <div className="overflow-x-auto rounded-lg border border-ink-200">
        <table className="tbl">
          <thead>
            <tr>
              <th>Code</th>
              <th>Parameter</th>
              <th>Unit</th>
              <th>Kind</th>
              <th>Target / expected</th>
              <th>Tol %</th>
              <th>Lower</th>
              <th>Upper</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const calc = r.kind === "NUMERIC" && n(r.target) != null && !r.lower && !r.upper ? limitsFor(Number(r.target), Number(r.tolerancePct || tol)) : null;
              return (
                <tr key={i}>
                  <td>
                    <input className="input mono w-28" disabled={!editable} value={r.code} onChange={(e) => set(i, { code: e.target.value })} />
                  </td>
                  <td>
                    <input className="input w-48" disabled={!editable} value={r.name} onChange={(e) => set(i, { name: e.target.value })} />
                  </td>
                  <td>
                    <input className="input w-16" disabled={!editable} value={r.unit} onChange={(e) => set(i, { unit: e.target.value })} />
                  </td>
                  <td>
                    <select className="input w-28" disabled={!editable} value={r.kind} onChange={(e) => set(i, { kind: e.target.value as Row["kind"] })}>
                      <option value="NUMERIC">Target ±%</option>
                      <option value="RANGE">Range</option>
                      <option value="TEXT">Text</option>
                    </select>
                  </td>
                  <td>
                    {r.kind === "TEXT" ? (
                      <input className="input w-40" disabled={!editable} value={r.expectedText} onChange={(e) => set(i, { expectedText: e.target.value })} />
                    ) : r.kind === "NUMERIC" ? (
                      <input className="input w-24" type="number" step="any" disabled={!editable} value={r.target} onChange={(e) => set(i, { target: e.target.value })} />
                    ) : (
                      <span className="text-ink-600">-</span>
                    )}
                  </td>
                  <td>{r.kind === "NUMERIC" && <input className="input w-16" type="number" step="any" placeholder={tol} disabled={!editable} value={r.tolerancePct} onChange={(e) => set(i, { tolerancePct: e.target.value })} />}</td>
                  <td>{r.kind !== "TEXT" && <input className="input w-24" type="number" step="any" placeholder={calc ? String(calc.lower) : ""} disabled={!editable} value={r.lower} onChange={(e) => set(i, { lower: e.target.value })} />}</td>
                  <td>{r.kind !== "TEXT" && <input className="input w-24" type="number" step="any" placeholder={calc ? String(calc.upper) : ""} disabled={!editable} value={r.upper} onChange={(e) => set(i, { upper: e.target.value })} />}</td>
                  <td>
                    {editable && (
                      <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Remove" onClick={() => setRows((x) => x.filter((_, k) => k !== i))}>
                        <Trash2 size={14} />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[12px] text-ink-600">For &quot;Target ±%&quot; leave lower/upper blank: the limits come from the target and tolerance (grey hint). Fill them in only to override.</p>
      {error && (
        <p role="alert" className="rounded-md bg-[#f7e1de] px-3 py-2 text-[13px] font-semibold text-danger">
          {error}
        </p>
      )}
      {editable && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRows((r) => [...r, { code: "", name: "", unit: "%", kind: "NUMERIC", target: "", tolerancePct: "", lower: "", upper: "", expectedText: "" }])}>
            <Plus size={14} /> Add parameter
          </button>
          <button className="btn btn-primary" disabled={busy || !rows.length} onClick={save}>
            {busy ? "Saving..." : "Save as draft"}
          </button>
        </div>
      )}
    </div>
  );
}
