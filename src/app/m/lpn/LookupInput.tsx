"use client";

import { useRouter } from "next/navigation";
import { ScanInput } from "../ScanInput";

export function LookupInput() {
  const router = useRouter();
  return <ScanInput onScan={(code) => router.push(`/m/lpn?code=${encodeURIComponent(code)}`)} placeholder="Scan LPN" />;
}
