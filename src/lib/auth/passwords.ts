import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { passwordRules } from "./password-rules";

// scrypt with N=2^15, r=8, p=3 (an OWASP-recommended setting). Same as Stock Control Room.
const SCRYPT = { N: 32768, r: 8, p: 3, maxmem: 96 * 1024 * 1024 };
const KEY_BYTES = 64;

function derive(password: string, salt: Buffer, options = SCRYPT): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, KEY_BYTES, options, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return ["scrypt", SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString("base64"), key.toString("base64")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, N, r, p, salt, key] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !key) return false;
  const expected = Buffer.from(key, "base64");
  const actual = await derive(password, Buffer.from(salt, "base64"), {
    N: Number(N),
    r: Number(r),
    p: Number(p),
    maxmem: SCRYPT.maxmem,
  });
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Spends the same time as a real check, so a wrong username cannot be told from a wrong password. */
export async function fakeVerify(): Promise<void> {
  await derive("not-a-real-password", Buffer.alloc(16));
}

const COMMON = new Set([
  "password1!",
  "passw0rd!",
  "passw0rd1!",
  "welcome1!",
  "qwerty123!",
  "abcd1234!",
  "agritech1!",
  "password123!",
  "welcome123!",
  "agritech123!",
  "technovation1!",
  "warehouse1!",
  "warehouse123!",
]);

export function passwordProblem(password: unknown): string | null {
  if (typeof password !== "string") return "Enter a password";
  if (password.length > 200) return "That password is too long";
  const failed = passwordRules(password).find((rule) => !rule.ok);
  if (failed) return `The password needs: ${failed.label.charAt(0).toLowerCase()}${failed.label.slice(1)}`;
  if (COMMON.has(password.toLowerCase())) return "That password is too easy to guess";
  return null;
}

export function usernameProblem(username: unknown): string | null {
  if (typeof username !== "string" || !/^[a-z0-9][a-z0-9._-]{2,39}$/.test(username)) {
    return "Usernames are 3 to 40 characters: lower-case letters, numbers, dots, dashes or underscores";
  }
  return null;
}
