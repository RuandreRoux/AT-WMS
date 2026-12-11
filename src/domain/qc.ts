/**
 * Quality: the incoming inspection (digital QC-INC form), release decisions with e-signature,
 * the sampling logbook with retention samples, holds, and lot status changes.
 */
import { ObjectId, type ClientSession } from "mongodb";
import { withTransaction } from "@/db/client";
import { col } from "@/db/collections";
import type { HoldDoc, HoldTarget, InspectionDoc, LotDoc, QcStatus, SampleDoc } from "@/db/types";
import { can } from "@/lib/auth/permissions";
import { verifyPassword } from "@/lib/auth/passwords";
import { codes } from "./codes";
import { audit, DomainError, ledger, notFound, requirePerm, siteSettings, stamp, type Ctx } from "./context";
import { decisionAllowed, evaluateInspection, type Decision } from "./qc-rules";

const oid = (id: string, what: string) => {
  if (!ObjectId.isValid(id)) throw notFound(what);
  return new ObjectId(id);
};

/** Re-entering the password is the electronic signature on QC decisions. */
export async function eSign(ctx: Ctx, password: string | undefined | null): Promise<void> {
  const fresh = await col(ctx.db).users.findOne({ _id: ctx.user._id });
  if (!password || !fresh || !(await verifyPassword(password, fresh.passwordHash))) {
    throw new DomainError("SIGNATURE", "Your password is needed to sign this decision, and it was not correct", 401);
  }
}

/**
 * Sets a lot's QC status and copies it to every LPN of the lot, with a STATUS ledger row per
 * LPN, in the caller's transaction.
 */
export async function setLotStatus(ctx: Ctx, lot: LotDoc, status: QcStatus, note: string, session: ClientSession): Promise<void> {
  const c = col(ctx.db);
  const now = new Date();
  const res = await c.lots.updateOne(
    { _id: lot._id, version: lot.version },
    {
      $set: { qcStatus: status, updatedAt: now },
      $push: { statusHistory: { status, at: now, by: ctx.user.name, note } },
      $inc: { version: 1 },
    },
    { session },
  );
  if (!res.modifiedCount) throw new DomainError("CONFLICT", "This batch changed while you were working. Please reload and try again.", 409);
  const lpns = await c.lpns.find({ lotId: lot._id, status: { $nin: ["CONSUMED", "SHIPPED", "EMPTY", "VOID"] } }, { session }).toArray();
  if (lpns.length) {
    await c.lpns.updateMany({ _id: { $in: lpns.map((l) => l._id) } }, { $set: { qcStatus: status, updatedAt: now }, $inc: { version: 1 } }, { session });
    await ledger(
      ctx,
      lpns.map((l) => ({
        type: "STATUS",
        lpnId: l._id,
        lpnCode: l.code,
        lotId: lot._id,
        lotCode: lot.code,
        itemId: l.itemId,
        itemCode: l.itemCode,
        qtyDelta: 0,
        qtyAfter: l.qty,
        uom: l.uom,
        statusFrom: lot.qcStatus,
        statusTo: status,
        note,
      })),
      session,
    );
  }
}

// ---------------------------------------------------------------- inspection

export interface InspectionPatch {
  version: number;
  delivery?: Partial<InspectionDoc["delivery"]>;
  packaging?: Partial<InspectionDoc["packaging"]>;
  results?: { code: string; coaValue?: number | null; measuredValue?: number | null; observedText?: string | null; matches?: boolean | null }[];
  comments?: string | null;
}

export async function saveInspection(ctx: Ctx, id: string, patch: InspectionPatch): Promise<InspectionDoc> {
  requirePerm(ctx, "qc.inspect");
  const c = col(ctx.db);
  const insp = await c.inspections.findOne({ _id: oid(id, "Inspection"), siteId: ctx.site._id });
  if (!insp) throw notFound("Inspection");
  if (insp.status === "COMPLETED") throw new DomainError("INSPECTION_CLOSED", "This inspection is already completed");
  const next: InspectionDoc = {
    ...insp,
    delivery: { ...insp.delivery, ...(patch.delivery ?? {}) },
    packaging: { ...insp.packaging, ...(patch.packaging ?? {}) },
    comments: patch.comments !== undefined ? patch.comments : insp.comments,
    results: insp.results.map((r) => {
      const p = patch.results?.find((x) => x.code === r.code);
      if (!p) return r;
      const num = (v: number | null | undefined, old: number | null | undefined) =>
        v === undefined ? old ?? null : v === null || !Number.isFinite(v) ? null : v;
      return {
        ...r,
        coaValue: num(p.coaValue, r.coaValue),
        measuredValue: num(p.measuredValue, r.measuredValue),
        observedText: p.observedText !== undefined ? p.observedText : r.observedText ?? null,
        matches: p.matches !== undefined ? p.matches : r.matches ?? null,
      };
    }),
  };
  const ev = evaluateInspection(next);
  const now = new Date();
  const res = await c.inspections.findOneAndUpdate(
    { _id: insp._id, version: patch.version },
    {
      $set: {
        delivery: next.delivery,
        packaging: next.packaging,
        results: ev.results,
        comments: next.comments ?? null,
        outcome: ev.outcome,
        failures: ev.failures,
        status: "IN_PROGRESS",
        inspectedBy: stamp(ctx, now),
        updatedAt: now,
      },
      $inc: { version: 1 },
    },
    { returnDocument: "after" },
  );
  if (!res) throw new DomainError("CONFLICT", "Someone else saved this inspection. Reload to see their changes.", 409);
  return res;
}

export async function decideInspection(
  ctx: Ctx,
  id: string,
  input: { decision: Decision; concession?: boolean; reason?: string | null; password: string },
): Promise<InspectionDoc> {
  requirePerm(ctx, "qc.release");
  await eSign(ctx, input.password);
  return withTransaction(ctx.db, async (session) => {
    const c = col(ctx.db);
    const settings = await siteSettings(ctx, session);
    const insp = await c.inspections.findOne({ _id: oid(id, "Inspection"), siteId: ctx.site._id }, { session });
    if (!insp) throw notFound("Inspection");
    if (insp.status === "COMPLETED") throw new DomainError("INSPECTION_CLOSED", "This inspection already has a decision");
    const lot = await c.lots.findOne({ _id: insp.lotId }, { session });
    if (!lot) throw notFound("Batch");

    const ev = evaluateInspection(insp);
    const allowed = decisionAllowed(ev.outcome, input.decision, {
      concession: !!input.concession,
      canConcede: can(ctx.user.role, "qc.concession"),
      reason: input.reason,
    });
    if (!allowed.ok) throw new DomainError(allowed.code, allowed.message, 409, { failures: ev.failures, missing: ev.missing });
    if (input.decision !== "RELEASED" && !input.reason?.trim()) {
      throw new DomainError("REASON", "Give a reason for rejecting or holding this batch");
    }
    if (settings.separateReleaser && input.decision === "RELEASED" && insp.inspectedBy?.userId.equals(ctx.user._id)) {
      throw new DomainError("FOUR_EYES", "This site needs a second person to release. Ask another QC manager to sign.", 409);
    }
    if (input.decision === "RELEASED" && lot.holdCount > 0) {
      throw new DomainError("LOT_ON_HOLD", "This batch has an active hold. Release the hold first.", 409);
    }

    const now = new Date();
    const concession = input.decision === "RELEASED" && ev.outcome !== "PASS";
    const note = concession
      ? `Released under concession: ${input.reason}`
      : input.decision === "RELEASED"
        ? `Released on ${insp.code}`
        : `${input.decision === "REJECTED" ? "Rejected" : "On hold"} on ${insp.code}: ${input.reason}`;

    const updated = await c.inspections.findOneAndUpdate(
      { _id: insp._id, version: insp.version },
      {
        $set: {
          status: "COMPLETED",
          outcome: ev.outcome,
          failures: ev.failures,
          results: ev.results,
          decision: input.decision,
          concessionReason: concession ? input.reason!.trim() : input.decision === "RELEASED" ? null : input.reason!.trim(),
          decidedBy: { ...stamp(ctx, now), signature: "PASSWORD" as const },
          updatedAt: now,
        },
        $inc: { version: 1 },
      },
      { returnDocument: "after", session },
    );
    if (!updated) throw new DomainError("CONFLICT", "The inspection changed. Reload and try again.", 409);

    await setLotStatus(ctx, lot, input.decision, note, session);

    if (input.decision === "REJECTED") {
      // Count it against the order, and send the stock to the reject cage.
      if (lot.poId) {
        const po = await c.purchaseOrders.findOne({ _id: lot.poId }, { session });
        const line = po?.lines.find((l) => l.itemId.equals(lot.itemId));
        if (po && line) {
          await c.purchaseOrders.updateOne(
            { _id: po._id, "lines.lineNo": line.lineNo },
            { $inc: { "lines.$.qtyRejected": lot.qtyReceived, version: 1 }, $push: { milestones: { type: "REJECTED", at: now, by: ctx.user.name, note: `${lot.code}: ${input.reason}` } } },
            { session },
          );
        }
      }
      const reject = await c.locations.findOne({ siteId: ctx.site._id, type: "REJECT", active: true }, { sort: { sequence: 1 }, session });
      const lpns = await c.lpns.find({ lotId: lot._id, status: { $in: ["RECEIVED", "STORED"] } }, { session }).toArray();
      if (lpns.length) {
        await c.tasks.updateMany({ lpnId: { $in: lpns.map((l) => l._id) }, status: "OPEN" }, { $set: { status: "CANCELLED", updatedAt: now } }, { session });
        const taskCodes = await codes.tasks(ctx, lpns.length, session);
        await c.tasks.insertMany(
          lpns.map((l, i) => ({
            _id: new ObjectId(),
            siteId: ctx.site._id,
            code: taskCodes[i],
            type: "MOVE" as const,
            status: "OPEN" as const,
            priority: 1,
            refType: "QC" as const,
            refId: insp._id,
            refCode: insp.code,
            itemId: l.itemId,
            itemCode: l.itemCode,
            itemName: l.itemName,
            lotId: lot._id,
            lotCode: lot.code,
            lpnId: l._id,
            lpnCode: l.code,
            qty: l.qty,
            qtyDone: 0,
            uom: l.uom,
            fromLocationId: l.locationId,
            fromLocationCode: l.locationCode,
            toLocationId: reject?._id ?? null,
            toLocationCode: reject?.code ?? null,
            createdAt: now,
            updatedAt: now,
          })),
          { session },
        );
      }
    }

    await audit(
      ctx,
      {
        action: `QC_${input.decision}`,
        entityType: "LOT",
        entityId: lot._id,
        entityCode: lot.code,
        before: { qcStatus: lot.qcStatus },
        after: { qcStatus: input.decision },
        details: { inspection: insp.code, outcome: ev.outcome, failures: ev.failures, concession, reason: input.reason ?? null, signature: "PASSWORD" },
      },
      session,
    );
    return updated;
  });
}

/**
 * A QC manager changes a lot's status outside an inspection, e.g. puts released stock on hold
 * for an investigation, or brings it back. Bringing it back to RELEASED needs a passing
 * inspection on record, or a concession.
 */
export async function changeLotStatus(
  ctx: Ctx,
  lotId: string,
  input: { status: "RELEASED" | "ON_HOLD" | "REJECTED"; reason: string; password: string; retestDate?: string | null; expiryDate?: string | null },
) {
  requirePerm(ctx, "qc.release");
  await eSign(ctx, input.password);
  if (!input.reason?.trim()) throw new DomainError("REASON", "Give a reason for the change");
  await withTransaction(ctx.db, async (session) => {
    const c = col(ctx.db);
    const lot = await c.lots.findOne({ _id: oid(lotId, "Batch"), siteId: ctx.site._id }, { session });
    if (!lot) throw notFound("Batch");
    if (input.status === "RELEASED") {
      if (lot.qcStatus === "QUARANTINE") throw new DomainError("USE_INSPECTION", "Release new stock through its inspection");
      const last = lot.qcInspectionId ? await c.inspections.findOne({ _id: lot.qcInspectionId }, { session }) : null;
      const passed = last?.status === "COMPLETED" && (last.outcome === "PASS" || !!last.concessionReason);
      if (!passed && !can(ctx.user.role, "qc.concession")) {
        throw new DomainError("QC_FAILED", "There is no passing inspection on record for this batch", 409);
      }
      if (lot.holdCount > 0) throw new DomainError("LOT_ON_HOLD", "This batch has an active hold. Release the hold first.", 409);
    }
    const set: Partial<LotDoc> = {};
    if (input.retestDate) set.retestDate = new Date(input.retestDate);
    if (input.expiryDate) set.expiryDate = new Date(input.expiryDate);
    if (Object.keys(set).length) {
      await c.lots.updateOne({ _id: lot._id }, { $set: set, $inc: { version: 1 } }, { session });
      lot.version += 1;
    }
    if ((set.expiryDate ?? lot.expiryDate) && input.status === "RELEASED" && (set.expiryDate ?? lot.expiryDate)! < new Date()) {
      throw new DomainError("LOT_EXPIRED", "Set a new expiry date in the future to release expired stock");
    }
    await setLotStatus(ctx, lot, input.status, input.reason.trim(), session);
    await audit(
      ctx,
      {
        action: "LOT_STATUS_CHANGED",
        entityType: "LOT",
        entityId: lot._id,
        entityCode: lot.code,
        before: { qcStatus: lot.qcStatus, retestDate: lot.retestDate, expiryDate: lot.expiryDate },
        after: { qcStatus: input.status, ...set },
        details: { reason: input.reason, signature: "PASSWORD" },
      },
      session,
    );
  });
}

// ---------------------------------------------------------------- samples (sampling logbook)

export async function takeSample(
  ctx: Ctx,
  input: { lotId: string; type: "RETENTION" | "TEST"; amount: number; unit: string; locationId?: string | null; inspectionId?: string | null },
): Promise<SampleDoc> {
  requirePerm(ctx, "qc.inspect");
  if (!(input.amount > 0)) throw new DomainError("BAD_QTY", "Enter the sample amount");
  return withTransaction(ctx.db, async (session) => {
    const c = col(ctx.db);
    const settings = await siteSettings(ctx, session);
    const lot = await c.lots.findOne({ _id: oid(input.lotId, "Batch"), siteId: ctx.site._id }, { session });
    if (!lot) throw notFound("Batch");
    const item = await c.items.findOne({ _id: lot.itemId }, { session });
    const location = input.locationId
      ? await c.locations.findOne({ _id: oid(input.locationId, "Location"), siteId: ctx.site._id }, { session })
      : await c.locations.findOne({ siteId: ctx.site._id, type: "RETENTION", active: true }, { sort: { sequence: 1 }, session });
    const stage = lot.origin === "RECEIPT" ? "INCOMING" : lot.itemType === "FG" ? "FG" : "PRODUCTION";
    const now = new Date();
    const retainUntil = new Date(now);
    retainUntil.setFullYear(retainUntil.getFullYear() + settings.retentionYears);
    const sample: SampleDoc = {
      _id: new ObjectId(),
      siteId: ctx.site._id,
      code: await codes.sample(ctx, stage === "INCOMING" ? "INC" : stage === "FG" ? "FG" : "PRD", session),
      type: input.type,
      stage,
      lotId: lot._id,
      lotCode: lot.code,
      itemId: lot.itemId,
      itemCode: lot.itemCode,
      itemName: lot.itemName,
      financialCode: item?.financialCode ?? item?.code ?? null,
      supplierName: lot.supplierName ?? null,
      supplierBatch: lot.supplierBatch ?? null,
      poNumber: lot.poNumber ?? null,
      amount: input.amount,
      unit: input.unit,
      locationId: location?._id ?? null,
      locationCode: location?.code ?? null,
      takenBy: stamp(ctx, now),
      retainUntil,
      disposedAt: null,
      disposedBy: null,
      createdAt: now,
    };
    await c.samples.insertOne(sample, { session });
    const inspId = input.inspectionId ? oid(input.inspectionId, "Inspection") : lot.qcInspectionId;
    if (inspId) {
      await c.inspections.updateOne({ _id: inspId, sampleId: null }, { $set: { sampleId: sample._id, sampleCode: sample.code } }, { session });
    }
    await audit(ctx, { action: "SAMPLE_TAKEN", entityType: "LOT", entityId: lot._id, entityCode: lot.code, details: { sample: sample.code, type: sample.type } }, session);
    return sample;
  });
}

export async function disposeSample(ctx: Ctx, sampleId: string, note?: string) {
  requirePerm(ctx, "qc.inspect");
  const c = col(ctx.db);
  const sample = await c.samples.findOne({ _id: oid(sampleId, "Sample"), siteId: ctx.site._id });
  if (!sample) throw notFound("Sample");
  if (sample.disposedAt) throw new DomainError("DISPOSED", "This sample was already disposed of");
  const early = sample.retainUntil > new Date();
  if (early && !can(ctx.user.role, "qc.release")) {
    throw new DomainError("RETENTION", `Retention samples are kept until ${sample.retainUntil.toISOString().slice(0, 10)}`);
  }
  await c.samples.updateOne({ _id: sample._id }, { $set: { disposedAt: new Date(), disposedBy: ctx.user.name } });
  await audit(ctx, { action: "SAMPLE_DISPOSED", entityType: "SAMPLE", entityId: sample._id, entityCode: sample.code, details: { early, note: note ?? null } });
}

// ---------------------------------------------------------------- holds

export async function placeHold(ctx: Ctx, input: { targetType: HoldTarget; code: string; reasonCode: string; note?: string | null }): Promise<HoldDoc> {
  requirePerm(ctx, "hold.manage");
  return withTransaction(ctx.db, async (session) => {
    const c = col(ctx.db);
    const code = input.code.trim().toUpperCase();
    let targetId: ObjectId;
    let targetCode: string;
    if (input.targetType === "LOT") {
      const lot = await c.lots.findOne({ siteId: ctx.site._id, code }, { session });
      if (!lot) throw notFound("Batch");
      targetId = lot._id;
      targetCode = lot.code;
      await c.lots.updateOne({ _id: lot._id }, { $inc: { holdCount: 1, version: 1 }, $push: { statusHistory: { status: "HOLD_PLACED", at: new Date(), by: ctx.user.name, note: input.reasonCode } } }, { session });
      await c.lpns.updateMany({ lotId: lot._id }, { $inc: { holdCount: 1, version: 1 } }, { session });
    } else if (input.targetType === "LPN") {
      const lpn = await c.lpns.findOne({ code, siteId: ctx.site._id }, { session });
      if (!lpn) throw notFound("LPN");
      targetId = lpn._id;
      targetCode = lpn.code;
      await c.lpns.updateOne({ _id: lpn._id }, { $inc: { holdCount: 1, version: 1 } }, { session });
    } else {
      const loc = await c.locations.findOne({ siteId: ctx.site._id, code }, { session });
      if (!loc) throw notFound("Location");
      targetId = loc._id;
      targetCode = loc.code;
      await c.locations.updateOne({ _id: loc._id }, { $inc: { holdCount: 1 } }, { session });
    }
    const now = new Date();
    const hold: HoldDoc = {
      _id: new ObjectId(),
      siteId: ctx.site._id,
      targetType: input.targetType,
      targetId,
      targetCode,
      reasonCode: input.reasonCode,
      note: input.note ?? null,
      status: "ACTIVE",
      placedBy: stamp(ctx, now),
      releasedBy: null,
      releaseNote: null,
      createdAt: now,
      updatedAt: now,
    };
    await c.holds.insertOne(hold, { session });
    await audit(ctx, { action: "HOLD_PLACED", entityType: input.targetType, entityId: targetId, entityCode: targetCode, details: { reason: input.reasonCode, note: input.note ?? null } }, session);
    return hold;
  });
}

export async function releaseHold(ctx: Ctx, holdId: string, note: string) {
  requirePerm(ctx, "hold.manage");
  if (!note?.trim()) throw new DomainError("REASON", "Say why the hold can be released");
  await withTransaction(ctx.db, async (session) => {
    const c = col(ctx.db);
    const hold = await c.holds.findOne({ _id: oid(holdId, "Hold"), siteId: ctx.site._id }, { session });
    if (!hold) throw notFound("Hold");
    if (hold.status !== "ACTIVE") throw new DomainError("HOLD_RELEASED", "This hold was already released");
    const dec = { $inc: { holdCount: -1, version: 1 } };
    if (hold.targetType === "LOT") {
      await c.lots.updateOne({ _id: hold.targetId }, { ...dec, $push: { statusHistory: { status: "HOLD_RELEASED", at: new Date(), by: ctx.user.name, note } } }, { session });
      await c.lpns.updateMany({ lotId: hold.targetId, holdCount: { $gt: 0 } }, dec, { session });
    } else if (hold.targetType === "LPN") {
      await c.lpns.updateOne({ _id: hold.targetId, holdCount: { $gt: 0 } }, dec, { session });
    } else {
      await c.locations.updateOne({ _id: hold.targetId, holdCount: { $gt: 0 } }, { $inc: { holdCount: -1 } }, { session });
    }
    await c.holds.updateOne({ _id: hold._id }, { $set: { status: "RELEASED", releasedBy: stamp(ctx), releaseNote: note, updatedAt: new Date() } }, { session });
    await audit(ctx, { action: "HOLD_RELEASED", entityType: hold.targetType, entityId: hold.targetId, entityCode: hold.targetCode, details: { note } }, session);
  });
}
