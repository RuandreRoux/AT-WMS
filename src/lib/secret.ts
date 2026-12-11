import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

/** Compares a presented bearer token with a configured secret in constant time. */
export function bearerMatches(req: Request, secret: string | undefined): boolean {
  if (!secret || secret.length < 16) return false;
  const header = req.headers.get("authorization") ?? "";
  const presented = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!presented) return false;
  const a = createHash("sha256").update(presented).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}
