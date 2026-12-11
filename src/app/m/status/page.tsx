"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/client";
import type { ScanResult } from "@/domain/scan";
import { ScanInput } from "../ScanInput";
import { Field, Screen } from "../Shell";
import { blockTitle, useFeedback } from "../useFeedback";

const fmtDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" }) : "-");

export default function StatusCheck() {
  const fb = useFeedback();
  const [r, setR] = useState<ScanResult | null>(null);
  const [busy, setBusy] = useState(false);

  async function scan(code: string) {
    setBusy(true);
    try {
      const res = await api<ScanResult>(`/api/scan/resolve?code=${encodeURIComponent(code)}`);
      setR(res);
      if (res.kind === "UNKNOWN") fb.fail(new Error(`${code} is not a known LPN, batch, location or order`), "NOT FOUND");
      else if (res.verdict === "USABLE") fb.ok("RELEASED: OK TO USE", res.title, res.message);
      else if (res.verdict === "WAIT") fb.wait("QUARANTINE: DO NOT USE", res.title, res.message ?? "Waiting for QC release");
      else if (res.verdict === "BLOCKED") fb.fail(Object.assign(new Error(res.message ?? "Not usable"), { code: res.blockCode }), res.blockCode ? blockTitle(res.blockCode) : "DO NOT USE");
      else fb.info(`${res.kind}: ${res.code}`, res.title, res.message);
    } catch (e) {
      setR(null);
      fb.fail(e);
    }
    setBusy(false);
  }

  return (
    <Screen title="Status check" step="Scan an LPN, batch, location or PO" shown={fb.shown}>
      <ScanInput onScan={scan} busy={busy} placeholder="Scan any barcode" />
      {r?.lpn && (
        <div className="card p-3">
          <Field label="LPN" value={r.lpn.code} mono />
          <Field label="Item" value={`${r.lpn.itemCode} ${r.lpn.itemName}`} />
          <Field label="AT batch" value={r.lpn.lotCode} mono />
          <Field label="QC status" value={r.lpn.qcStatus} />
          <Field label="Qty" value={`${r.lpn.qty} ${r.lpn.uom}${r.lpn.allocatedQty ? ` (${r.lpn.allocatedQty} allocated)` : ""}`} />
          <Field label="Location" value={r.lpn.locationCode} mono />
          <Field label="LPN status" value={r.lpn.status} />
          {r.lot && <Field label="Supplier batch" value={r.lot.supplierBatch ?? "-"} mono />}
          {r.lot && <Field label="Expiry" value={fmtDate(r.lot.expiryDate)} />}
          {r.lpn.holdCount > 0 && <Field label="Holds" value={r.lpn.holdCount} />}
          <Link className="btn btn-ghost mt-2 w-full justify-center" href={`/m/lpn?code=${encodeURIComponent(r.lpn.code)}`}>
            Details and history
          </Link>
        </div>
      )}
      {!r?.lpn && r?.lot && (
        <div className="card p-3">
          <Field label="AT batch" value={r.lot.code} mono />
          <Field label="Item" value={`${r.lot.itemCode} ${r.lot.itemName}`} />
          <Field label="QC status" value={r.lot.qcStatus} />
          <Field label="Supplier" value={r.lot.supplierName ?? "-"} />
          <Field label="Supplier batch" value={r.lot.supplierBatch ?? "-"} mono />
          <Field label="Expiry" value={fmtDate(r.lot.expiryDate)} />
          <Field label="Retest" value={fmtDate(r.lot.retestDate)} />
        </div>
      )}
      {r?.location && (
        <div className="card p-3">
          <Field label="Location" value={r.location.code} mono />
          <Field label="Name" value={r.location.name} />
          <Field label="Type" value={r.location.type} />
          <Field label="LPNs here" value={r.location.lpns} />
          <Field label="Blocked" value={r.location.blocked ? "Yes" : "No"} />
        </div>
      )}
      {r?.po && (
        <div className="card p-3">
          <Field label="PO" value={r.po.poNumber} mono />
          <Field label="Supplier" value={r.po.supplierName} />
          <Field label="Status" value={r.po.status} />
        </div>
      )}
    </Screen>
  );
}
