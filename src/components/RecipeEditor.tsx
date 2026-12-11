"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/client";

interface Opt {
  id: string;
  label: string;
  uom: string;
}
interface Comp {
  item: string;
  qty: string;
  tolerancePct: string;
  notes: string;
}
interface Check {
  code: string;
  name: string;
  unit: string;
  lower: string;
  upper: string;
  expectedText: string;
}
export interface RecipeInit {
  code: string;
  name: string;
  productItemId: string;
  batchSize: number;
  batchUom: string;
  components: { itemId: string; qty: number; tolerancePct: number; notes?: string }[];
  checks: { code: string; name: string; unit: string; lower?: number | null; upper?: number | null; expectedText?: string | null }[];
  instructions?: string;
}

export function RecipeEditor({ products, items, initial }: { products: Opt[]; items: Opt[]; initial?: RecipeInit }) {
  const router = useRouter();
  const label = (id: string) => items.find((i) => i.id === id)?.label ?? "";
  const [head, setHead] = useState({
    code: initial?.code ?? "",
    name: initial?.name ?? "",
    productItemId: initial?.productItemId ?? "",
    batchSize: String(initial?.batchSize ?? 1000),
    batchUom: initial?.batchUom ?? "L",
    instructions: initial?.instructions ?? "",
  });
  const [comps, setComps] = useState<Comp[]>(initial?.components.map((c) => ({ item: label(c.itemId), qty: String(c.qty), tolerancePct: String(c.tolerancePct), notes: c.notes ?? "" })) ?? [{ item: "", qty: "", tolerancePct: "2", notes: "" }]);
  const [checks, setChecks] = useState<Check[]>(
    initial?.checks.map((c) => ({ code: c.code, name: c.name, unit: c.unit, lower: c.lower?.toString() ?? "", upper: c.upper?.toString() ?? "", expectedText: c.expectedText ?? "" })) ?? [
      { code: "PH", name: "pH", unit: "", lower: "", upper: "", expectedText: "" },
      { code: "SG", name: "Specific gravity", unit: "", lower: "", upper: "", expectedText: "" },
      { code: "APPEARANCE", name: "Appearance", unit: "", lower: "", upper: "", expectedText: "Clear, no sediment" },
    ],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const components = comps.map((c, i) => {
        const it = items.find((x) => x.label === c.item);
        if (!it) throw new Error(`Component ${i + 1}: choose an item from the list`);
        return { itemId: it.id, qty: Number(c.qty), tolerancePct: Number(c.tolerancePct || 0), notes: c.notes || null };
      });
      const r = await api<{ _id: string }>("/api/recipes", {
        json: { ...head, batchSize: Number(head.batchSize), instructions: head.instructions || null, components, checks: checks.filter((c) => c.code && c.name).map((c) => ({ ...c, expectedText: c.expectedText || null })) },
      });
      router.push(`/production/recipes/${r._id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
      setBusy(false);
    }
  }

  const setC = (i: number, p: Partial<Comp>) => setComps((x) => x.map((c, k) => (k === i ? { ...c, ...p } : c)));
  const setK = (i: number, p: Partial<Check>) => setChecks((x) => x.map((c, k) => (k === i ? { ...c, ...p } : c)));
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="block">
          <span className="caps mb-1 block">Recipe code *</span>
          <input className="input mono" value={head.code} disabled={!!initial} onChange={(e) => setHead({ ...head, code: e.target.value.toUpperCase() })} />
        </label>
        <label className="block sm:col-span-2">
          <span className="caps mb-1 block">Name *</span>
          <input className="input" value={head.name} onChange={(e) => setHead({ ...head, name: e.target.value })} />
        </label>
        <label className="block">
          <span className="caps mb-1 block">Bulk product *</span>
          <select className="input" value={head.productItemId} onChange={(e) => setHead({ ...head, productItemId: e.target.value })}>
            <option value="">Choose...</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="caps mb-1 block">Batch size *</span>
          <input className="input" type="number" min={0} step="any" value={head.batchSize} onChange={(e) => setHead({ ...head, batchSize: e.target.value })} />
        </label>
        <label className="block">
          <span className="caps mb-1 block">Batch unit</span>
          <select className="input" value={head.batchUom} onChange={(e) => setHead({ ...head, batchUom: e.target.value })}>
            <option>L</option>
            <option>kg</option>
          </select>
        </label>
      </div>
      <section>
        <h3 className="caps mb-2">Components (quantity per batch, in the item&apos;s unit, in addition order)</h3>
        <datalist id="recipe-items">
          {items.map((i) => (
            <option key={i.id} value={i.label} />
          ))}
        </datalist>
        <div className="space-y-2">
          {comps.map((c, i) => (
            <div key={i} className="flex flex-wrap items-end gap-2">
              <span className="w-6 pb-2 text-[12px] text-ink-600">{(i + 1) * 10}</span>
              <input className="input min-w-64 flex-1" list="recipe-items" placeholder="Item" value={c.item} onChange={(e) => setC(i, { item: e.target.value })} />
              <input className="input w-28" type="number" step="any" min={0} placeholder={`Qty ${items.find((x) => x.label === c.item)?.uom ?? ""}`} value={c.qty} onChange={(e) => setC(i, { qty: e.target.value })} />
              <input className="input w-20" type="number" step="any" min={0} placeholder="±%" value={c.tolerancePct} onChange={(e) => setC(i, { tolerancePct: e.target.value })} title="Tolerance %" />
              <input className="input w-48" placeholder="Notes (e.g. add slowly)" value={c.notes} onChange={(e) => setC(i, { notes: e.target.value })} />
              <button type="button" className="btn btn-ghost btn-icon btn-sm mb-1" aria-label="Remove" onClick={() => setComps((x) => x.filter((_, k) => k !== i))}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
        <button type="button" className="btn btn-ghost btn-sm mt-2" onClick={() => setComps((x) => [...x, { item: "", qty: "", tolerancePct: "2", notes: "" }])}>
          <Plus size={14} /> Add component
        </button>
      </section>
      <section>
        <h3 className="caps mb-2">In-process checks</h3>
        <div className="space-y-2">
          {checks.map((c, i) => (
            <div key={i} className="flex flex-wrap items-end gap-2">
              <input className="input mono w-28" placeholder="Code" value={c.code} onChange={(e) => setK(i, { code: e.target.value.toUpperCase() })} />
              <input className="input w-48" placeholder="Name" value={c.name} onChange={(e) => setK(i, { name: e.target.value })} />
              <input className="input w-16" placeholder="Unit" value={c.unit} onChange={(e) => setK(i, { unit: e.target.value })} />
              <input className="input w-24" type="number" step="any" placeholder="Lower" value={c.lower} onChange={(e) => setK(i, { lower: e.target.value })} />
              <input className="input w-24" type="number" step="any" placeholder="Upper" value={c.upper} onChange={(e) => setK(i, { upper: e.target.value })} />
              <input className="input w-48" placeholder="Or expected text" value={c.expectedText} onChange={(e) => setK(i, { expectedText: e.target.value })} />
              <button type="button" className="btn btn-ghost btn-icon btn-sm mb-1" aria-label="Remove" onClick={() => setChecks((x) => x.filter((_, k) => k !== i))}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
        <button type="button" className="btn btn-ghost btn-sm mt-2" onClick={() => setChecks((x) => [...x, { code: "", name: "", unit: "", lower: "", upper: "", expectedText: "" }])}>
          <Plus size={14} /> Add check
        </button>
      </section>
      <label className="block">
        <span className="caps mb-1 block">Instructions</span>
        <textarea className="input min-h-28" value={head.instructions} onChange={(e) => setHead({ ...head, instructions: e.target.value })} />
      </label>
      {error && (
        <p role="alert" className="rounded-md bg-[#f7e1de] px-3 py-2 text-[13px] font-semibold text-danger">
          {error}
        </p>
      )}
      <button className="btn btn-primary" disabled={busy} onClick={save}>
        {busy ? "Saving..." : "Save as draft"}
      </button>
    </div>
  );
}
