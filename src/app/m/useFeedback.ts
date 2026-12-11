"use client";

import { useState } from "react";
import { ApiError } from "@/lib/client";
import { beep } from "@/components/feedback";
import type { Tone } from "./Verdict";

export interface Shown {
  tone: Tone;
  title: string;
  lines: string[];
}

/** Holds the last result shown on a scanner screen and makes the matching sound. */
export function useFeedback() {
  const [shown, setShown] = useState<Shown | null>(null);
  return {
    shown,
    clear: () => setShown(null),
    ok(title: string, ...lines: (string | null | undefined | false)[]) {
      beep(true);
      setShown({ tone: "ok", title, lines: lines.filter(Boolean) as string[] });
    },
    info(title: string, ...lines: (string | null | undefined | false)[]) {
      setShown({ tone: "info", title, lines: lines.filter(Boolean) as string[] });
    },
    wait(title: string, ...lines: (string | null | undefined | false)[]) {
      beep(false);
      setShown({ tone: "wait", title, lines: lines.filter(Boolean) as string[] });
    },
    fail(err: unknown, fallback = "Refused") {
      beep(false);
      const code = err instanceof ApiError ? err.code : undefined;
      setShown({ tone: "block", title: code ? blockTitle(code) : fallback, lines: [err instanceof Error ? err.message : String(err)] });
    },
  };
}

const TITLES: Record<string, string> = {
  LOT_QUARANTINE: "QUARANTINE: DO NOT USE",
  LOT_ON_HOLD: "ON HOLD: DO NOT USE",
  LOT_REJECTED: "REJECTED: DO NOT USE",
  LOT_EXPIRED: "EXPIRED: DO NOT USE",
  RETEST_DUE: "RETEST DUE: DO NOT USE",
  LPN_ON_HOLD: "LPN ON HOLD",
  LOCATION_BLOCKED: "LOCATION BLOCKED",
  WRONG_ITEM: "WRONG ITEM",
  WRONG_LOT: "WRONG BATCH",
  LPN_NOT_AVAILABLE: "NOT AVAILABLE",
  INSUFFICIENT_QTY: "NOT ENOUGH STOCK",
  WRONG_SITE: "WRONG SITE",
  NOT_FOUND: "NOT FOUND",
};

export const blockTitle = (code: string) => TITLES[code] ?? code.replace(/_/g, " ");
