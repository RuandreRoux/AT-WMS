"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/client";

interface Opt {
  id: string;
  label: string;
  uom?: string;
  available?: number;
}

export function SoForm({ customers, items }: { customers: Opt[]; items: Opt[] }) {
  const router = useRouter();
  const [head, setHead] = useState({ customerId: "", customerRef: "", requiredDate: "" });
  const [lines, setLines] = useState([{ item: "", qty: "" }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          const body = {
            customerId: head.customerId,
            customerRef: head.customerRef || null,
            requiredDate: head.requiredDate || null,
            lines: lines.map((l, i) => {
              const it = items.find((x) => x.label === l.item);
              if (!it) throw new Error(`Line ${i + 1}: choose a product from the list`);
              return { itemId: it.id, qty: Number(l.qty) };
            }),
          };
          const r = await api<{ _id: string }>("/api/sales-orders", { json: body });
          router.push(`/outbound/${r._id}`);
        } catch (err) {
          setError(err instanceof Error ? err.message : "Could not create");
          setBusy(false);
        }
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="caps mb-1 block">Customer *</span>
          <select className="input" required value={head.customerId} onChange={(e) => setHead({ ...head, customerId: e.target.value })}>
            <option value="">Choose...</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="caps mb-1 block">Customer reference</span>
          <input className="input" value={head.customerRef} onChange={(e) => setHead({ ...head, customerRef: e.target.value })} />
        </label>
        <label className="block">
          <span className="caps mb-1 block">Required date</span>
          <input className="input" type="date" value={head.requiredDate} onChange={(e) => setHead({ ...head, requiredDate: e.target.value })} />
        </label>
      </div>
      <datalist id="so-items">
        {items.map((i) => (
          <option key={i.id} value={i.label} />
        ))}
      </datalist>
      <div className="space-y-2">
        {lines.map((l, i) => {
          const it = items.find((x) => x.label === l.item);
          return (
            <div key={i} className="flex flex-wrap items-end gap-2">
              <input className="input min-w-72 flex-1" list="so-items" placeholder="Finished product" value={l.item} onChange={(e) => setLines((x) => x.map((y, k) => (k === i ? { ...y, item: e.target.value } : y)))} />
              <input className="input w-32" type="number" min={0} step="any" required placeholder={`Qty ${it?.uom ?? ""}`} value={l.qty} onChange={(e) => setLines((x) => x.map((y, k) => (k === i ? { ...y, qty: e.target.value } : y)))} />
              {it && <span className="pb-2 text-[12px] text-ink-600">{it.available ?? 0} {it.uom} released</span>}
              {lines.length > 1 && (
                <button type="button" className="btn btn-ghost btn-icon btn-sm mb-1" aria-label="Remove" onClick={() => setLines((x) => x.filter((_, k) => k !== i))}>
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          );
        })}
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLines((x) => [...x, { item: "", qty: "" }])}>
          <Plus size={14} /> Add line
        </button>
      </div>
      {error && (
        <p role="alert" className="rounded-md bg-[#f7e1de] px-3 py-2 text-[13px] font-semibold text-danger">
          {error}
        </p>
      )}
      <button className="btn btn-primary" disabled={busy}>
        {busy ? "Creating..." : "Create sales order"}
      </button>
    </form>
  );
}
