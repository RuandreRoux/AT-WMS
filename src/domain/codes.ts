import type { ClientSession } from "mongodb";
import { counterKeys, formats, nextSeq, yymmdd } from "@/db/counters";
import type { Ctx } from "./context";

/** Reserves `n` consecutive numbers and returns them formatted. */
async function block(ctx: Ctx, key: string, n: number, fmt: (k: number) => string, session?: ClientSession): Promise<string[]> {
  if (n <= 0) return [];
  const last = await nextSeq(ctx.db, key, session, n);
  return Array.from({ length: n }, (_, i) => fmt(last - n + 1 + i));
}

export const codes = {
  lpns: (ctx: Ctx, n: number, s?: ClientSession) =>
    block(ctx, counterKeys.lpn(ctx.site.shortCode), n, (k) => formats.lpn(ctx.site.shortCode, k), s),
  grn: async (ctx: Ctx, s?: ClientSession) =>
    (await block(ctx, counterKeys.grn(ctx.site.shortCode), 1, (k) => formats.grn(ctx.site.shortCode, k), s))[0],
  lot: async (ctx: Ctx, kind: "R" | "B", s?: ClientSession, at = new Date()) => {
    const day = yymmdd(at, ctx.site.timezone);
    return (await block(ctx, counterKeys.lot(ctx.site.shortCode, kind, day), 1, (k) => formats.lot(ctx.site.shortCode, kind, day, k), s))[0];
  },
  inspection: async (ctx: Ctx, s?: ClientSession) =>
    (await block(ctx, counterKeys.inspection(ctx.site.shortCode), 1, (k) => formats.inspection(ctx.site.shortCode, k), s))[0],
  sample: async (ctx: Ctx, stage: "INC" | "PRD" | "FG", s?: ClientSession) =>
    (await block(ctx, counterKeys.sample(ctx.site.shortCode, stage), 1, (k) => formats.sample(ctx.site.code, stage, k), s))[0],
  mo: async (ctx: Ctx, s?: ClientSession) =>
    (await block(ctx, counterKeys.mo(ctx.site.shortCode), 1, (k) => formats.mo(ctx.site.shortCode, k), s))[0],
  so: async (ctx: Ctx, s?: ClientSession) =>
    (await block(ctx, counterKeys.so(ctx.site.shortCode), 1, (k) => formats.so(ctx.site.shortCode, k), s))[0],
  shipment: async (ctx: Ctx, s?: ClientSession) =>
    (await block(ctx, counterKeys.shipment(ctx.site.shortCode), 1, (k) => formats.shipment(ctx.site.shortCode, k), s))[0],
  tasks: (ctx: Ctx, n: number, s?: ClientSession) =>
    block(ctx, counterKeys.task(ctx.site.shortCode), n, (k) => formats.task(ctx.site.shortCode, k), s),
  count: async (ctx: Ctx, s?: ClientSession) =>
    (await block(ctx, counterKeys.count(ctx.site.shortCode), 1, (k) => formats.count(ctx.site.shortCode, k), s))[0],
  inbound: async (ctx: Ctx, s?: ClientSession) =>
    (await block(ctx, counterKeys.inbound(ctx.site.shortCode), 1, (k) => formats.inbound(ctx.site.shortCode, k), s))[0],
};
