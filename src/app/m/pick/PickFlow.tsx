"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";
import { Pill } from "@/components/ui";
import { ScanInput } from "../ScanInput";
import { Field, Screen } from "../Shell";
import { useFeedback } from "../useFeedback";

export interface PickTaskView {
  id: string;
  code: string;
  refCode: string | null;
  itemCode: string | null;
  itemName: string | null;
  lotCode: string | null;
  lpnCode: string | null;
  fromLocationCode: string | null;
  toLocationCode: string | null;
  qty: number;
  qtyDone: number;
  uom: string;
  priority: number;
}

/**
 * Pick: choose a task, go to the location, scan the LPN. The server runs the QC gate on every
 * scan; anything not released (quarantine, hold, rejected, expired) comes back red and is logged.
 */
export function PickFlow({ tasks }: { tasks: PickTaskView[] }) {
  const router = useRouter();
  const fb = useFeedback();
  const [task, setTask] = useState<PickTaskView | null>(null);
  const [qty, setQty] = useState("");
  const [busy, setBusy] = useState(false);
  const remaining = task ? Math.round((task.qty - task.qtyDone) * 1000) / 1000 : 0;

  async function scan(code: string) {
    if (!task) return;
    setBusy(true);
    try {
      const r = await api<{ pickedLpnCode: string; qty: number; uom: string; split: boolean; taskDone: boolean; warnings: string[] }>(`/api/tasks/${task.id}/pick`, {
        json: { lpnCode: code, qty: qty === "" ? null : Number(qty) },
      });
      fb.ok(
        "PICKED: RELEASED STOCK",
        `${r.qty} ${r.uom} from ${code}${r.split ? ` (split to ${r.pickedLpnCode})` : ""}.`,
        `Take it to ${task.toLocationCode ?? "staging"}.`,
        r.taskDone ? `Task ${task.code} complete.` : `Still to pick: ${Math.round((remaining - r.qty) * 1000) / 1000} ${r.uom}.`,
        ...r.warnings,
      );
      setQty("");
      if (r.taskDone) setTask(null);
      else setTask({ ...task, qtyDone: task.qtyDone + r.qty });
      router.refresh();
    } catch (e) {
      fb.fail(e, "DO NOT PICK");
    }
    setBusy(false);
  }

  if (!task) {
    return (
      <Screen title="Pick" step={tasks.length ? "Choose a pick task" : undefined} shown={fb.shown} onDismiss={fb.clear}>
        {tasks.length === 0 && <div className="card p-6 text-center text-ink-600">No open pick tasks at this site.</div>}
        <ul className="space-y-2">
          {tasks.map((t) => (
            <li key={t.id}>
              <button className="card w-full p-3 text-left active:scale-[0.99]" onClick={() => (fb.clear(), setTask(t))}>
                <div className="flex items-center justify-between">
                  <span className="mono text-[13px] text-ink-600">
                    {t.code} · {t.refCode}
                  </span>
                  {t.priority <= 2 && <Pill value="Urgent" tone="danger" />}
                </div>
                <div className="font-display text-[17px] font-extrabold text-ink-900">{t.itemName}</div>
                <div className="text-[14px] text-ink-800">
                  {Math.round((t.qty - t.qtyDone) * 1000) / 1000} {t.uom} from <span className="mono font-bold">{t.fromLocationCode ?? "any"}</span> → {t.toLocationCode}
                </div>
              </button>
            </li>
          ))}
        </ul>
      </Screen>
    );
  }

  return (
    <Screen title={`Pick ${task.code}`} step="Scan the LPN you are picking" shown={fb.shown}>
      <div className="card p-3">
        <Field label="Order" value={task.refCode} mono />
        <Field label="Item" value={`${task.itemCode} ${task.itemName}`} />
        {task.lotCode && <Field label="Batch" value={task.lotCode} mono />}
        <Field label="Go to" value={<span className="text-[20px]">{task.fromLocationCode ?? "any location"}</span>} mono />
        {task.lpnCode && <Field label="Suggested LPN" value={task.lpnCode} mono />}
        <Field label="To pick" value={`${remaining} ${task.uom}`} />
        <Field label="Deliver to" value={task.toLocationCode} mono />
      </div>
      <label className="block">
        <span className="caps mb-1 block">Qty to take (blank = what is needed)</span>
        <input className="input h-12 text-[18px]" type="number" inputMode="decimal" step="any" min={0} value={qty} onChange={(e) => setQty(e.target.value)} placeholder={String(remaining)} />
      </label>
      <ScanInput onScan={scan} busy={busy} placeholder="Scan LPN" />
      <button className="btn btn-ghost w-full justify-center" onClick={() => (fb.clear(), setTask(null))}>
        Back to task list
      </button>
    </Screen>
  );
}
