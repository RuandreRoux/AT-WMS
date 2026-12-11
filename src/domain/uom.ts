import type { Uom } from "@/db/types";
import { round3 } from "./context";

/**
 * Converts a quantity between kg and L using specific gravity (kg per L).
 * EA only converts to EA.
 */
export function convert(qty: number, from: Uom, to: Uom, specificGravity: number): number {
  if (from === to) return round3(qty);
  if (from === "EA" || to === "EA") throw new Error(`Cannot convert ${from} to ${to}`);
  if (!(specificGravity > 0)) throw new Error("Specific gravity must be greater than zero");
  if (from === "L" && to === "kg") return round3(qty * specificGravity);
  return round3(qty / specificGravity); // kg -> L
}

export function formatQty(qty: number, uom: Uom): string {
  const digits = uom === "EA" ? 0 : Math.abs(qty) < 10 ? 3 : Math.abs(qty) < 1000 ? 2 : 1;
  return `${qty.toLocaleString("en-AU", { maximumFractionDigits: digits })} ${uom}`;
}
