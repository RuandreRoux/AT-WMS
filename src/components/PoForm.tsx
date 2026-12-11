"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/client";

interface Opt {
  id: string;
  code: string;
  name: string;
  uom?: string;
  status?: string;
  country?: string | null;
}

export function PoForm({ suppliers, items }: { suppliers: Opt[]; items: Opt[] }) {
  const router = useRouter();
  const [f, setF] = useState({ poNumber: "", supplierId: "", orderDate: new Date().toISOString().slice(0, 10), eta: "", etd: "", shippingMode: "SEA", incoterms: "", originCountry: "", reference: "", notes: "" });
  const [lines, setLines] = useState([{ item: "", qty: "" }]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF((s) => ({ ...s, [k]: v }));
  const byLabel = (label: string) => items.find((i) => `${i.code} - ${i.name}` === label || i.code === label.trim().toUpperCase() || i.code === label.trim());
  const sup = suppliers.find((s) => s.id === f.supplierId);

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        const parsed = lines.filter((l) => l.item || l.qty).map((l, i) => {
          const it = byLabel(l.item);
          if (!it) throw new Error(`Line ${i + 1}: choose an item from the list`);
          return { itemId: it.id, qty: Number(l.qty) };
        });
        setBusy(true);
        try {
          const res = await api<{ id: string }>("/api/pos", { json: { ...f, originCountry: f.originCountry || sup?.country || null, lines: parsed } });
          router.push(`/orders/${res.id}`);
        } catch (err) {
          setError(err instanceof Error ? err.message : "Could not save");
          setBusy(false);
        }
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="caps mb-1 block">PO number *</span>
          <input className="input mono" value={f.poNumber} onChange={(e) => set("poNumber", e.target.value.toUpperCase())} required maxLength={60} />
        </label>
        <label className="block sm:col-span-2">
          <span className="caps mb-1 block">Supplier *</span>
          <select className="input" value={f.supplierId} onChange={(e) => set("supplierId", e.target.value)} required>
            <option value="">Choose...</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id} disabled={s.status === "BLOCKED"}>
                {s.code} - {s.name} {s.status !== "APPROVED" ? `(${s.status})` : ""}
              </option>
            ))}
          </select>
          {sup && sup.status !== "APPROVED" && <span className="mt-1 block text-[12px] font-semibold text-[#8a5800]">This supplier is {sup.status?.toLowerCase()}.</span>}
        </label>
        <label className="block">
          <span className="caps mb-1 block">Order date</span>
          <input className="input" type="date" value={f.orderDate} onChange={(e) => set("orderDate", e.target.value)} />
        </label>
        <label className="block">
          <span className="caps mb-1 block">ETD</span>
          <input className="input" type="date" value={f.etd} onChange={(e) => set("etd", e.target.value)} />
        </label>
        <label className="block">
          <span className="caps mb-1 block">ETA</span>
          <input className="input" type="date" value={f.eta} onChange={(e) => set("eta", e.target.value)} />
        </label>
        <label className="block">
          <span className="caps mb-1 block">Shipping mode</span>
          <select className="input" value={f.shippingMode} onChange={(e) => set("shippingMode", e.target.value)}>
            {["SEA", "AIR", "ROAD", "RAIL"].map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="caps mb-1 block">Incoterms</span>
          <input className="input" value={f.incoterms} onChange={(e) => set("incoterms", e.target.value.toUpperCase())} placeholder="CIF, FOB, DAP..." />
        </label>
        <label className="block">
          <span className="caps mb-1 block">Origin country</span>
          <input className="input" value={f.originCountry} onChange={(e) => set("originCountry", e.target.value)} placeholder={sup?.country ?? ""} />
        </label>
        <label className="block sm:col-span-3">
          <span className="caps mb-1 block">Reference / notes</span>
          <input className="input" value={f.reference} onChange={(e) => set("reference", e.target.value)} />
        </label>
      </div>

      <div>
        <div className="caps mb-2">Lines</div>
        <datalist id="po-items">
          {items.map((i) => (
            <option key={i.id} value={`${i.code} - ${i.name}`} />
          ))}
        </datalist>
        <div className="space-y-2">
          {lines.map((l, i) => {
            const it = byLabel(l.item);
            return (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <span className="w-6 text-right text-[12px] text-ink-600">{i + 1}</span>
                <input
                  className="input min-w-[260px] flex-1"
                  list="po-items"
                  placeholder="Item code or name"
                  value={l.item}
                  onChange={(e) => setLines((s) => s.map((x, k) => (k === i ? { ...x, item: e.target.value } : x)))}
                />
                <input
                  className="input w-36"
                  type="number"
                  step="any"
                  min="0"
                  placeholder="Qty"
                  value={l.qty}
                  onChange={(e) => setLines((s) => s.map((x, k) => (k === i ? { ...x, qty: e.target.value } : x)))}
                />
                <span className="w-8 text-[12px] text-ink-600">{it?.uom ?? ""}</span>
                <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Remove line" onClick={() => setLines((s) => (s.length > 1 ? s.filter((_, k) => k !== i) : s))}>
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })}
        </div>
        <button type="button" className="btn btn-ghost btn-sm mt-2" onClick={() => setLines((s) => [...s, { item: "", qty: "" }])}>
          <Plus size={14} /> Add line
        </button>
      </div>
      {error && (
        <p role="alert" className="rounded-md bg-[#f7e1de] px-3 py-2 text-[13px] font-semibold text-danger">
          {error}
        </p>
      )}
      <button className="btn btn-primary" disabled={busy}>
        {busy ? "Saving..." : "Create purchase order"}
      </button>
    </form>
  );
}
