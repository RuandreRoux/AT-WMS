/**
 * npm run docs:data-model
 * Regenerates the "Collection reference" part of docs/DATA_MODEL.md from src/db/schema.ts, so the
 * document always matches the validators and indexes the database actually enforces.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { COLLECTIONS } from "@/db/schema";

type S = Record<string, unknown>;
const START = "<!-- reference:start -->";
const END = "<!-- reference:end -->";

function typeOf(s: S | undefined): string {
  if (!s) return "";
  if (Array.isArray(s.enum)) return (s.enum as unknown[]).filter((x) => x !== null).join(" \\| ") + ((s.enum as unknown[]).includes(null) ? " \\| null" : "");
  const t = Array.isArray(s.bsonType) ? (s.bsonType as string[]) : [s.bsonType as string];
  const base = t.filter((x) => x !== "null");
  let out = base.some((x) => ["double", "int", "long", "decimal"].includes(x)) ? "number" : base.join(" \\| ");
  if (out === "array" && s.items) out = `array of ${typeOf(s.items as S) || "object"}`;
  if (out === "object" && Array.isArray(s.required) && (s.required as string[]).length) out = `object {${(s.required as string[]).join(", ")}}`;
  if (typeof s.minimum === "number") out += ` ≥ ${s.minimum}`;
  if (typeof s.pattern === "string") out += ` \`${s.pattern}\``;
  if (t.includes("null")) out += " \\| null";
  return out;
}

const lines: string[] = [START, "", "_Generated from `src/db/schema.ts` by `npm run docs:data-model`. Do not edit by hand._", ""];
for (const c of COLLECTIONS) {
  const js = (c.validator as { $jsonSchema: S }).$jsonSchema;
  const props = (js.properties ?? {}) as Record<string, S>;
  const required = new Set((js.required as string[]) ?? []);
  lines.push(`### \`${c.name}\``, "");
  lines.push("| Field | Type | Required |", "|---|---|---|");
  for (const [k, s] of Object.entries(props)) lines.push(`| \`${k}\` | ${typeOf(s)} | ${required.has(k) ? "yes" : ""} |`);
  for (const k of required) if (!(k in props)) lines.push(`| \`${k}\` | any | yes |`);
  lines.push("", "| Index | Keys | Options |", "|---|---|---|");
  for (const ix of c.indexes) {
    const opts = [
      ix.unique ? "unique" : "",
      ix.expireAfterSeconds !== undefined ? `TTL ${ix.expireAfterSeconds}s` : "",
      ix.partialFilterExpression ? `partial ${JSON.stringify(ix.partialFilterExpression)}` : "",
      ix.sparse ? "sparse" : "",
    ].filter(Boolean);
    lines.push(`| \`${ix.name}\` | \`${JSON.stringify(ix.key)}\` | ${opts.join(", ")} |`);
  }
  lines.push("");
}
lines.push(END);

const path = resolve(process.cwd(), "docs/DATA_MODEL.md");
const doc = readFileSync(path, "utf8");
const a = doc.indexOf(START);
const b = doc.indexOf(END);
if (a < 0 || b < 0) throw new Error("docs/DATA_MODEL.md has no reference markers");
writeFileSync(path, doc.slice(0, a) + lines.join("\n") + doc.slice(b + END.length));
console.log(`docs/DATA_MODEL.md: ${COLLECTIONS.length} collections`);
