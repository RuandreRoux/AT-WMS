"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";

interface Line {
  locationCode: string;
  lpnCode: string | null;
  itemCode: string | null;
  lotCode: string | null;
  expectedQty: number | null;
  countedQty: number | null;
  found: boolean | null;
  unexpected: boolean;
}

/** Blind count entry: per location, count each LPN found, add unexpected ones, or mark empty. */
export function CountSheet({ id, lines, blind, open }: { id: string; lines: Line[]; blind: boolean; open: boolean }) {
  const router = useRouter();
  const [vals, setVals] = useState<Record<string, string>>({});
  const [extra, setExtra] = useState<Record<string, { lpn: string; qty: string }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const locs = [...new Set(lines.map((l) => l.locationCode))];

  async function post(key: string, json: unknown) {
    setBusy(key);
    setError(null);
    try {
      await api(`/api/counts/${id}/record`, { json });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not record");
    }
    setBusy(null);
  }

  return (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="rounded-md bg-[#f7e1de] px-3 py-2 text-[13px] font-semibold text-danger">
          {error}
        </p>
      )}
      {locs.map((loc) => {
        const ls = lines.filter((l) => l.locationCode === loc);
        const ex = extra[loc] ?? { lpn: "", qty: "" };
        return (
          <div key={loc} className="rounded-lg border border-ink-200 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="mono font-bold">{loc}</span>
              {open && (
                <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => post(`${loc}-empty`, { locationCode: loc, lpnCode: null, countedQty: 0 })}>
                  Nothing else here
                </button>
              )}
            </div>
            <table className="tbl">
              <thead>
                <tr>
                  <th>LPN</th>
                  <th>Item / batch</th>
                  {!blind || !open ? <th>Expected</th> : null}
                  <th>Counted</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {ls.map((l, i) => {
                  const key = `${loc}-${l.lpnCode ?? i}`;
                  const variance = l.countedQty != null && l.expectedQty != null ? Math.round((l.countedQty - l.expectedQty) * 1000) / 1000 : null;
                  return (
                    <tr key={key}>
                      <td className="mono">
                        {l.lpnCode ?? <span className="text-ink-600">(expected empty)</span>}
                        {l.unexpected && <span className="pill pill-warn ml-1">found here</span>}
                      </td>
                      <td className="text-[12px]">
                        {l.itemCode} <span className="mono">{l.lotCode}</span>
                      </td>
                      {!blind || !open ? <td className="num">{l.expectedQty ?? 0}</td> : null}
                      <td>
                        {open && l.lpnCode ? (
                          <input
                            className="input w-28"
                            type="number"
                            step="any"
                            min={0}
                            defaultValue={l.countedQty ?? ""}
                            onChange={(e) => setVals({ ...vals, [key]: e.target.value })}
                            aria-label={`Counted ${l.lpnCode}`}
                          />
                        ) : (
                          <span className={`num ${l.found === false ? "font-semibold text-danger" : ""}`}>{l.countedQty ?? "-"}{l.found === false ? " (not found)" : ""}</span>
                        )}
                      </td>
                      <td>
                        {open && l.lpnCode ? (
                          <button className="btn btn-ghost btn-sm" disabled={!!busy || vals[key] === undefined || vals[key] === ""} onClick={() => post(key, { locationCode: loc, lpnCode: l.lpnCode, countedQty: Number(vals[key]) })}>
                            {l.countedQty != null ? "Update" : "Record"}
                          </button>
                        ) : variance ? (
                          <span className={`text-[12px] font-semibold ${variance < 0 ? "text-danger" : "text-[#8a5800]"}`}>{variance > 0 ? "+" : ""}{variance}</span>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {open && (
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <input className="input mono w-56" placeholder="Other LPN found here" value={ex.lpn} onChange={(e) => setExtra({ ...extra, [loc]: { ...ex, lpn: e.target.value.toUpperCase() } })} />
                <input className="input w-28" type="number" step="any" min={0} placeholder="Qty" value={ex.qty} onChange={(e) => setExtra({ ...extra, [loc]: { ...ex, qty: e.target.value } })} />
                <button className="btn btn-ghost btn-sm" disabled={!!busy || !ex.lpn || ex.qty === ""} onClick={() => post(`${loc}-x`, { locationCode: loc, lpnCode: ex.lpn, countedQty: Number(ex.qty) }).then(() => setExtra({ ...extra, [loc]: { lpn: "", qty: "" } }))}>
                  Add
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
