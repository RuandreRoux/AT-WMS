"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, CircleDashed, Paperclip, Save, ShieldCheck, XCircle } from "lucide-react";
import type { InspectionResult } from "@/db/types";
import { evaluateInspection } from "@/domain/qc-rules";
import { api } from "@/lib/client";

type Tri = boolean | null;
interface Props {
  id: string;
  version: number;
  type: "INCOMING" | "IN_PROCESS" | "FG" | "DISPATCH";
  completed: boolean;
  delivery: { deliveryNoteMatch: Tri; productMatch: Tri; supplierMatch: Tri };
  packaging: { tearsHolesLeaks: Tri; moistureDamage: Tri; contamination: Tri; photoTaken: Tri };
  results: InspectionResult[];
  comments: string;
  canInspect: boolean;
  canRelease: boolean;
  canConcede: boolean;
  attachments: { id: string; url: string; fileName: string; kind: string }[];
  lotId: string;
}

function YesNo({ value, onChange, good, disabled }: { value: Tri; onChange: (v: Tri) => void; good: boolean; disabled?: boolean }) {
  const btn = (v: boolean, label: string) => {
    const on = value === v;
    const tone = on ? (v === good ? "bg-brand text-white border-brand" : "bg-danger text-white border-danger") : "bg-white text-ink-800 border-ink-200";
    return (
      <button type="button" disabled={disabled} onClick={() => onChange(on ? null : v)} className={`min-w-14 rounded-md border px-3 py-1.5 text-[13px] font-bold ${tone}`} aria-pressed={on}>
        {label}
      </button>
    );
  };
  return (
    <div className="flex gap-1.5">
      {btn(true, "Yes")}
      {btn(false, "No")}
    </div>
  );
}

const PassIcon = ({ pass }: { pass: boolean | null }) =>
  pass === null ? <CircleDashed size={18} className="text-ink-400" /> : pass ? <CheckCircle2 size={18} className="text-brand" /> : <XCircle size={18} className="text-danger" />;

const numOrNull = (s: string) => (s.trim() === "" ? null : Number(s));

export function InspectionForm(p: Props) {
  const router = useRouter();
  const [version, setVersion] = useState(p.version);
  const [delivery, setDelivery] = useState(p.delivery);
  const [packaging, setPackaging] = useState(p.packaging);
  const [results, setResults] = useState(p.results);
  const [comments, setComments] = useState(p.comments);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [decision, setDecision] = useState<"RELEASED" | "REJECTED" | "ON_HOLD">("RELEASED");
  const [concession, setConcession] = useState(false);
  const [reason, setReason] = useState("");
  const [password, setPassword] = useState("");
  const ro = p.completed || !p.canInspect;

  const ev = useMemo(() => evaluateInspection({ type: p.type, delivery, packaging, results }), [p.type, delivery, packaging, results]);
  const setR = (code: string, patch: Partial<InspectionResult>) => {
    setResults((rs) => rs.map((r) => (r.code === code ? { ...r, ...patch } : r)));
    setDirty(true);
  };

  async function save(): Promise<boolean> {
    setBusy("save");
    setMsg(null);
    try {
      const r = await api<{ version: number }>(`/api/inspections/${p.id}`, {
        method: "PATCH",
        json: {
          version,
          delivery,
          packaging,
          comments: comments || null,
          results: results.map((r) => ({ code: r.code, coaValue: r.coaValue ?? null, measuredValue: r.measuredValue ?? null, observedText: r.observedText ?? null, matches: r.matches ?? null })),
        },
      });
      setVersion(r.version);
      setDirty(false);
      setMsg({ tone: "ok", text: "Saved" });
      router.refresh();
      return true;
    } catch (e) {
      setMsg({ tone: "err", text: e instanceof Error ? e.message : "Could not save" });
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function decide() {
    if (dirty && !(await save())) return;
    setBusy("decide");
    setMsg(null);
    try {
      await api(`/api/inspections/${p.id}/decide`, { json: { decision, concession: decision === "RELEASED" && concession, reason: reason || null, password } });
      setPassword("");
      router.refresh();
    } catch (e) {
      setMsg({ tone: "err", text: e instanceof Error ? e.message : "Could not record the decision" });
    } finally {
      setBusy(null);
    }
  }

  async function upload(file: File, kind: string) {
    setBusy("upload");
    setMsg(null);
    const fd = new FormData();
    fd.set("file", file);
    fd.set("kind", kind);
    fd.set("entityType", "INSPECTION");
    fd.set("entityId", p.id);
    try {
      const res = await fetch("/api/attachments", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Upload failed");
      if (kind === "PHOTO" && packaging.photoTaken !== true) {
        setPackaging((x) => ({ ...x, photoTaken: true }));
        setDirty(true);
      }
      router.refresh();
    } catch (e) {
      setMsg({ tone: "err", text: e instanceof Error ? e.message : "Upload failed" });
    } finally {
      setBusy(null);
    }
  }

  const row = (label: string, value: Tri, onChange: (v: Tri) => void, good: boolean) => (
    <div className="flex items-center justify-between gap-3 border-b border-ink-100 py-2 last:border-0">
      <span className="flex items-center gap-2 text-[14px]">
        <PassIcon pass={value === null ? null : value === good} /> {label}
      </span>
      <YesNo value={value} onChange={onChange} good={good} disabled={ro} />
    </div>
  );

  const outcomeTone = ev.outcome === "PASS" ? "bg-brand-50 text-brand-800" : ev.outcome === "FAIL" ? "bg-[#f7e1de] text-danger" : "bg-ink-50 text-ink-800";

  return (
    <div className="space-y-5">
      <div className={`flex flex-wrap items-center gap-3 rounded-lg p-3 ${outcomeTone}`}>
        {ev.outcome === "PASS" ? <CheckCircle2 /> : ev.outcome === "FAIL" ? <XCircle /> : <AlertTriangle />}
        <div className="font-display text-[15px] font-bold">
          {ev.outcome === "PASS" ? "All checks match: the batch can be released" : ev.outcome === "FAIL" ? `${ev.failures.length} check${ev.failures.length === 1 ? "" : "s"} failed` : `${ev.missing.length} check${ev.missing.length === 1 ? "" : "s"} still to complete`}
        </div>
        <div className="text-[12px]">All must match to change status to RELEASED.</div>
      </div>

      {p.type === "INCOMING" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-lg border border-ink-200 p-3">
            <h3 className="caps mb-1">Delivery and identification</h3>
            {row("Delivery note matches the PO", delivery.deliveryNoteMatch, (v) => (setDelivery({ ...delivery, deliveryNoteMatch: v }), setDirty(true)), true)}
            {row("Product name matches", delivery.productMatch, (v) => (setDelivery({ ...delivery, productMatch: v }), setDirty(true)), true)}
            {row("Supplier name matches", delivery.supplierMatch, (v) => (setDelivery({ ...delivery, supplierMatch: v }), setDirty(true)), true)}
          </section>
          <section className="rounded-lg border border-ink-200 p-3">
            <h3 className="caps mb-1">Packaging integrity</h3>
            {row("Tears, holes or leaks?", packaging.tearsHolesLeaks, (v) => (setPackaging({ ...packaging, tearsHolesLeaks: v }), setDirty(true)), false)}
            {row("Moisture damage?", packaging.moistureDamage, (v) => (setPackaging({ ...packaging, moistureDamage: v }), setDirty(true)), false)}
            {row("Contamination?", packaging.contamination, (v) => (setPackaging({ ...packaging, contamination: v }), setDirty(true)), false)}
            {row("Photograph taken?", packaging.photoTaken, (v) => (setPackaging({ ...packaging, photoTaken: v }), setDirty(true)), true)}
          </section>
        </div>
      )}

      <section>
        <h3 className="caps mb-2">Analysis against the specification</h3>
        {results.length === 0 ? (
          <p className="rounded-lg bg-[#fdf1dc] p-3 text-[13px] text-[#8a5800]">This item has no approved specification, so only the delivery and packaging checks apply. Add a spec under Quality, Specifications.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-ink-200">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Parameter</th>
                  <th>Spec</th>
                  <th>Limits</th>
                  <th>COA value</th>
                  <th>Our result</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {ev.results.map((r) => (
                  <tr key={r.code} className={r.pass === false ? "bg-[#fbeeec]" : ""}>
                    <td>
                      <div className="font-semibold">{r.name}</div>
                      <div className="mono text-[11px] text-ink-600">{r.code}</div>
                    </td>
                    <td className="num">{r.kind === "TEXT" ? r.expectedText : r.target != null ? `${r.target} ${r.unit}` : "-"}</td>
                    <td className="num text-[12px]">{r.kind === "TEXT" ? "must match" : `${r.lower ?? "-"} to ${r.upper ?? "-"}`}</td>
                    <td>
                      {r.kind === "TEXT" ? (
                        <span className="text-[12px] text-ink-600">-</span>
                      ) : (
                        <input
                          className="input w-28"
                          type="number"
                          step="any"
                          disabled={ro}
                          defaultValue={r.coaValue ?? ""}
                          onChange={(e) => setR(r.code, { coaValue: numOrNull(e.target.value) })}
                          aria-label={`${r.name} COA value`}
                        />
                      )}
                    </td>
                    <td>
                      {r.kind === "TEXT" ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <input className="input w-40" disabled={ro} placeholder="Observed" defaultValue={r.observedText ?? ""} onChange={(e) => setR(r.code, { observedText: e.target.value || null })} aria-label={`${r.name} observed`} />
                          <YesNo value={r.matches ?? null} onChange={(v) => setR(r.code, { matches: v })} good disabled={ro} />
                        </div>
                      ) : (
                        <input
                          className="input w-28"
                          type="number"
                          step="any"
                          disabled={ro}
                          placeholder={r.kind === "RANGE" ? "Measured" : "Optional"}
                          defaultValue={r.measuredValue ?? ""}
                          onChange={(e) => setR(r.code, { measuredValue: numOrNull(e.target.value) })}
                          aria-label={`${r.name} measured`}
                        />
                      )}
                    </td>
                    <td>
                      <PassIcon pass={r.pass} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <label className="block">
          <span className="caps mb-1 block">Comments</span>
          <textarea className="input min-h-24" disabled={ro} value={comments} onChange={(e) => (setComments(e.target.value), setDirty(true))} />
        </label>
        <div>
          <span className="caps mb-1 block">COA and photos</span>
          <ul className="mb-2 space-y-1 text-[13px]">
            {p.attachments.length === 0 && <li className="text-ink-600">None yet</li>}
            {p.attachments.map((a) => (
              <li key={a.id}>
                <a className="link" href={a.url} target="_blank" rel="noreferrer">
                  <Paperclip size={13} className="inline" /> {a.kind}: {a.fileName}
                </a>
              </li>
            ))}
          </ul>
          {!ro && (
            <div className="flex flex-wrap gap-2">
              {(["COA", "PHOTO"] as const).map((k) => (
                <label key={k} className="btn btn-ghost btn-sm cursor-pointer">
                  <Paperclip size={14} /> Add {k === "COA" ? "COA" : "photo"}
                  <input
                    type="file"
                    className="hidden"
                    accept={k === "COA" ? "application/pdf,image/*" : "image/*"}
                    capture={k === "PHOTO" ? "environment" : undefined}
                    onChange={(e) => e.target.files?.[0] && upload(e.target.files[0], k)}
                  />
                </label>
              ))}
            </div>
          )}
        </div>
      </section>

      {msg && (
        <p role={msg.tone === "err" ? "alert" : "status"} className={`rounded-md px-3 py-2 text-[13px] font-semibold ${msg.tone === "err" ? "bg-[#f7e1de] text-danger" : "bg-brand-50 text-brand-800"}`}>
          {msg.text}
        </p>
      )}

      {!ro && (
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn btn-ghost" onClick={save} disabled={!!busy}>
            <Save size={15} /> {busy === "save" ? "Saving..." : dirty ? "Save inspection" : "Saved"}
          </button>
          {!p.canRelease && <span className="text-[12px] text-ink-600">A QC manager signs the release decision.</span>}
        </div>
      )}

      {!p.completed && p.canRelease && (
        <section className="rounded-lg border-2 border-ink-200 p-4">
          <h3 className="mb-3 flex items-center gap-2 font-display text-[15px] font-bold text-ink-900">
            <ShieldCheck size={18} /> Decision and e-signature
          </h3>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["RELEASED", "Release", "btn-primary"],
                ["ON_HOLD", "Put on hold", "btn-ghost"],
                ["REJECTED", "Reject", "btn-danger"],
              ] as const
            ).map(([v, label]) => (
              <label key={v} className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-[13px] font-bold ${decision === v ? "border-ink-900 bg-ink-50" : "border-ink-200"}`}>
                <input type="radio" name="decision" checked={decision === v} onChange={() => setDecision(v)} /> {label}
              </label>
            ))}
          </div>
          {decision === "RELEASED" && ev.outcome === "FAIL" && (
            <div className="mt-3 rounded-md bg-[#fdf1dc] p-3 text-[13px] text-[#8a5800]">
              <b>Failed checks:</b> {ev.failures.join("; ")}.
              {p.canConcede ? (
                <label className="mt-2 flex items-center gap-2 font-semibold">
                  <input type="checkbox" className="check" checked={concession} onChange={(e) => setConcession(e.target.checked)} /> Release under concession (QC manager)
                </label>
              ) : (
                <div className="mt-1">Only a QC manager can release under concession.</div>
              )}
            </div>
          )}
          {decision === "RELEASED" && ev.outcome === "INCOMPLETE" && <p className="mt-3 text-[13px] text-[#8a5800]">Still to complete: {ev.missing.join("; ")}.</p>}
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {(decision !== "RELEASED" || concession) && (
              <label className="block">
                <span className="caps mb-1 block">{decision === "RELEASED" ? "Concession reason (min 10 characters)" : "Reason"} *</span>
                <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} />
              </label>
            )}
            <label className="block">
              <span className="caps mb-1 block">Your password (signature) *</span>
              <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
          </div>
          <button className={`btn mt-3 ${decision === "REJECTED" ? "btn-danger" : "btn-primary"}`} disabled={!!busy || !password} onClick={decide}>
            {busy === "decide" ? "Signing..." : `Sign: ${decision === "RELEASED" ? "release" : decision === "ON_HOLD" ? "put on hold" : "reject"}`}
          </button>
        </section>
      )}
    </div>
  );
}
