"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Paperclip } from "lucide-react";

/** Upload a COA, photo or document against a batch, receipt, shipment or production order. */
export function AttachmentUpload({ entityType, entityId, kinds = ["COA", "PHOTO", "DOCUMENT"] }: { entityType: string; entityId: string; kinds?: ("COA" | "PHOTO" | "DOCUMENT")[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function upload(file: File, kind: string) {
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.set("file", file);
    fd.set("kind", kind);
    fd.set("entityType", entityType);
    fd.set("entityId", entityId);
    try {
      const res = await fetch("/api/attachments", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Upload failed");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    }
    setBusy(false);
  }
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {kinds.map((k) => (
          <label key={k} className={`btn btn-ghost btn-sm cursor-pointer ${busy ? "opacity-50" : ""}`}>
            <Paperclip size={14} /> {k === "COA" ? "COA" : k === "PHOTO" ? "Photo" : "Document"}
            <input type="file" className="hidden" disabled={busy} accept={k === "PHOTO" ? "image/*" : "application/pdf,image/*"} capture={k === "PHOTO" ? "environment" : undefined} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0], k)} />
          </label>
        ))}
      </div>
      {error && <p className="mt-1 text-[12px] font-semibold text-danger">{error}</p>}
    </div>
  );
}
