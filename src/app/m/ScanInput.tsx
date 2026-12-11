"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ScanLine, X } from "lucide-react";

/**
 * Scan field for handhelds. Zebra/Honeywell keyboard-wedge scanners type the code then Enter;
 * phones can use the camera (Code 128, QR, DataMatrix). Keeps focus so the next scan just works.
 */
export function ScanInput({ onScan, placeholder = "Scan", label, busy, autoFocus = true }: { onScan: (code: string) => void; placeholder?: string; label?: string; busy?: boolean; autoFocus?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [camera, setCamera] = useState(false);
  useEffect(() => {
    if (autoFocus && !busy) ref.current?.focus();
  }, [autoFocus, busy, label]);
  const submit = (raw: string) => {
    const code = raw.trim().toUpperCase();
    if (!code) return;
    setValue("");
    onScan(code);
  };
  return (
    <div>
      {label && <div className="mb-1 text-[13px] font-bold uppercase tracking-wide text-ink-600">{label}</div>}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit(value);
        }}
      >
        <div className="relative flex-1">
          <ScanLine size={20} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
          <input
            ref={ref}
            className="input mono h-14 pl-11 text-[18px]"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={placeholder}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
            enterKeyHint="go"
            disabled={busy}
            aria-label={label ?? placeholder}
          />
        </div>
        <button type="button" className="btn btn-ghost h-14 w-14 justify-center" aria-label="Scan with camera" onClick={() => setCamera(true)}>
          <Camera size={22} />
        </button>
      </form>
      {camera && (
        <CameraScan
          onClose={() => setCamera(false)}
          onResult={(c) => {
            setCamera(false);
            submit(c);
          }}
        />
      )}
    </div>
  );
}

function CameraScan({ onResult, onClose }: { onResult: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let stop: (() => void) | undefined;
    let done = false;
    (async () => {
      try {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromConstraints({ video: { facingMode: "environment" } }, video.current!, (result) => {
          if (result && !done) {
            done = true;
            controls.stop();
            onResult(result.getText());
          }
        });
        stop = () => controls.stop();
      } catch (e) {
        setError(e instanceof Error && e.name === "NotAllowedError" ? "Camera permission was refused." : "No camera available. Use the scanner or type the code.");
      }
    })();
    return () => stop?.();
  }, [onResult]);
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black">
      <div className="flex items-center justify-between p-3 text-white">
        <span className="font-bold">Point the camera at the barcode</span>
        <button className="btn btn-ghost h-10 w-10 justify-center bg-white" onClick={onClose} aria-label="Close camera">
          <X size={20} />
        </button>
      </div>
      {error ? <p className="p-6 text-center text-white">{error}</p> : <video ref={video} className="w-full flex-1 object-cover" muted playsInline />}
      <div className="pointer-events-none absolute inset-x-10 top-1/2 h-24 -translate-y-1/2 rounded-lg border-4 border-lime" />
    </div>
  );
}
