"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Uploads one file to an API route and shows the JSON report. */
export function Upload({ url, accept, label = "Upload", extra }: { url: string; accept: string; label?: string; extra?: Record<string, string> }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<unknown>(null);
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!file) return;
        setBusy(true);
        setError(null);
        setReport(null);
        const fd = new FormData();
        fd.append("file", file);
        for (const [k, v] of Object.entries(extra ?? {})) fd.append(k, v);
        const res = await fetch(url, { method: "POST", body: fd });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) setError(data.error ?? "Upload failed");
        else {
          setReport(data);
          router.refresh();
        }
        setBusy(false);
      }}
    >
      <input type="file" accept={accept} className="block text-[13px]" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      <button className="btn btn-primary" disabled={!file || busy}>
        {busy ? "Uploading..." : label}
      </button>
      {error && (
        <p role="alert" className="rounded-md bg-[#f7e1de] px-3 py-2 text-[13px] font-semibold text-danger">
          {error}
        </p>
      )}
      {report !== null && <pre className="max-h-96 overflow-auto rounded-md bg-ink-50 p-3 text-[12px]">{JSON.stringify(report, null, 2)}</pre>}
    </form>
  );
}
