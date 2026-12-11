"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";
import { ScanInput } from "../ScanInput";
import { Screen } from "../Shell";
import { useFeedback } from "../useFeedback";

export interface CountView {
  id: string;
  code: string;
  blind: boolean;
  locations: { code: string; done: boolean }[];
}

/** Blind cycle count: scan the location, scan each LPN there, key the quantity counted. */
export function CountFlow({ counts }: { counts: CountView[] }) {
  const router = useRouter();
  const fb = useFeedback();
  const [countId, setCountId] = useState<string | null>(counts.length === 1 ? counts[0].id : null);
  const [loc, setLoc] = useState<string | null>(null);
  const [lpn, setLpn] = useState<string | null>(null);
  const [qty, setQty] = useState("");
  const [busy, setBusy] = useState(false);
  const count = counts.find((c) => c.id === countId) ?? null;

  function scanLocation(code: string) {
    if (!count) return;
    if (!count.locations.some((l) => l.code === code)) {
      fb.fail(new Error(`${code} is not part of ${count.code}`), "NOT IN THIS COUNT");
      return;
    }
    fb.info(`At ${code}`, "Scan each LPN here and key what you count. Tap “Nothing else here” when the location is done.");
    setLoc(code);
  }

  async function save(lpnCode: string | null, countedQty: number) {
    if (!count || !loc) return;
    setBusy(true);
    try {
      await api(`/api/counts/${count.id}/record`, { json: { locationCode: loc, lpnCode, countedQty } });
      fb.ok("COUNT SAVED", lpnCode ? `${lpnCode}: ${countedQty}` : `${loc} done: anything not scanned is marked not found`);
      setLpn(null);
      setQty("");
      router.refresh();
    } catch (e) {
      fb.fail(e);
    }
    setBusy(false);
  }

  if (!count) {
    return (
      <Screen title="Cycle count" shown={fb.shown}>
        {counts.length === 0 && <div className="card p-6 text-center text-ink-600">No open counts. Create one on the desktop (Inventory, Counts).</div>}
        <ul className="space-y-2">
          {counts.map((c) => (
            <li key={c.id}>
              <button className="card w-full p-3 text-left" onClick={() => setCountId(c.id)}>
                <div className="mono font-bold">{c.code}</div>
                <div className="text-[14px] text-ink-600">
                  {c.locations.filter((l) => l.done).length} of {c.locations.length} locations counted{c.blind ? " · blind" : ""}
                </div>
              </button>
            </li>
          ))}
        </ul>
      </Screen>
    );
  }

  return (
    <Screen title={`Count ${count.code}`} step={!loc ? "Scan a location" : lpn ? "Key the quantity" : `At ${loc}: scan an LPN`} shown={fb.shown}>
      {!loc ? (
        <>
          <ScanInput key="loc" onScan={scanLocation} placeholder="Scan location" />
          <div className="flex flex-wrap gap-1.5">
            {count.locations.map((l) => (
              <span key={l.code} className={`mono rounded px-2 py-1 text-[12px] ${l.done ? "bg-brand-100 text-brand" : "bg-white text-ink-600 ring-1 ring-ink-200"}`}>
                {l.code}
              </span>
            ))}
          </div>
        </>
      ) : !lpn ? (
        <>
          <ScanInput key="lpn" onScan={(c) => (c === "EMPTY" ? save(null, 0) : (setLpn(c), fb.clear()))} busy={busy} placeholder="Scan LPN" />
          <div className="grid grid-cols-2 gap-2">
            <button className="btn btn-ghost justify-center" onClick={() => save(null, 0)} disabled={busy}>
              Nothing else here
            </button>
            <button className="btn btn-ghost justify-center" onClick={() => (setLoc(null), fb.clear())}>
              Next location
            </button>
          </div>
        </>
      ) : (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (qty !== "") save(lpn, Number(qty));
          }}
        >
          <div className="card p-3">
            <div className="caps">LPN</div>
            <div className="mono text-[20px] font-bold">{lpn}</div>
          </div>
          <input className="input h-14 text-[22px]" autoFocus type="number" inputMode="decimal" step="any" min={0} value={qty} onChange={(e) => setQty(e.target.value)} placeholder="Qty counted" />
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn btn-ghost justify-center" onClick={() => setLpn(null)}>
              Back
            </button>
            <button className="btn btn-primary justify-center" disabled={busy || qty === ""}>
              Save count
            </button>
          </div>
        </form>
      )}
    </Screen>
  );
}
