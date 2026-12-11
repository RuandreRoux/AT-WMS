/**
 * Inventory control and QC rejection: split/merge, adjustments with approval threshold,
 * blind cycle counts with variance approval, rejection to the reject cage, sampling logbook,
 * and the purchase-order lifecycle.
 */
import { ObjectId } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { col } from "@/db/collections";
import { adjustLpn, approveCount, createCount, mergeLpns, moveLpn, recordCount, splitLpn, submitCount } from "@/domain/inventory";
import { addMilestone, closePo, createPo, importPos } from "@/domain/purchase-orders";
import { decideInspection, saveInspection, takeSample } from "@/domain/qc";
import { receive } from "@/domain/receiving";
import { dropWorld, makeWorld, PASSWORD, rejects, type World } from "./helpers";

let w: World;
beforeAll(async () => {
  w = await makeWorld("inv");
});
afterAll(async () => dropWorld(w));

const c = () => col(w.db);
const state: Record<string, string> = {};

describe("purchase orders", () => {
  it("creates, advances through shipping milestones and imports from a spreadsheet", async () => {
    const sup = (await c().suppliers.findOne({ code: "DEMO-PACMIN" }))!;
    const urea = (await c().items.findOne({ code: "D_URPG" }))!;
    const po = await createPo(w.as.admin, { poNumber: "po-9001", supplierId: sup._id.toHexString(), eta: "2027-02-01", shippingMode: "SEA", lines: [{ itemId: urea._id.toHexString(), qty: 24000 }] });
    expect(po.poNumber).toBe("PO-9001");
    expect(po.status).toBe("OPEN");
    await addMilestone(w.as.admin, po._id.toHexString(), { type: "SHIPPED", note: "MV Demo Star" });
    expect((await c().purchaseOrders.findOne({ _id: po._id }))!.status).toBe("IN_TRANSIT");
    await rejects(createPo(w.as.admin, { poNumber: "PO-9001", supplierId: sup._id.toHexString(), lines: [{ itemId: urea._id.toHexString(), qty: 1 }] }), "DUPLICATE");
    const blocked = (await c().suppliers.findOne({ code: "DEMO-BLOCKED" }))!;
    await rejects(createPo(w.as.admin, { poNumber: "PO-9002", supplierId: blocked._id.toHexString(), lines: [{ itemId: urea._id.toHexString(), qty: 1 }] }), "SUPPLIER_BLOCKED");
    await rejects(createPo(w.as.operator, { poNumber: "PO-9003", supplierId: sup._id.toHexString(), lines: [{ itemId: urea._id.toHexString(), qty: 1 }] }), "FORBIDDEN");
    await closePo(w.as.admin, po._id.toHexString(), "CANCEL", "Ordered in error");
    expect((await c().purchaseOrders.findOne({ _id: po._id }))!.status).toBe("CANCELLED");

    const report = await importPos(w.as.admin, [
      { poNumber: "IMP-1", supplierCode: "DEMO-NORDIC", itemCode: "AUS_0076", qty: 5000, eta: "2027-03-01" },
      { poNumber: "IMP-1", supplierCode: "DEMO-NORDIC", itemCode: "D_BAP", qty: 500 },
      { poNumber: "IMP-2", supplierCode: "NOPE", itemCode: "D_BAP", qty: 500 },
    ] as never);
    expect(report.created).toEqual(["IMP-1"]);
    expect(report.errors.length).toBeGreaterThan(0); // unknown supplier on IMP-2
    const imp = (await c().purchaseOrders.findOne({ poNumber: "IMP-1" }))!;
    expect(imp.lines).toHaveLength(2);
    expect(imp.source).toBe("IMPORT");
  });
});

describe("rejection", () => {
  it("rejects a failed lot, sends it to the reject cage and counts it against the PO", async () => {
    const po = (await c().purchaseOrders.findOne({ poNumber: "DEMO-4500102" }))!;
    const res = await receive(w.as.operator, {
      poId: po._id.toHexString(),
      deliveryNote: "QC-1",
      checks: { deliveryNoteMatch: true, productMatch: true, supplierMatch: true },
      lines: [{ poLineNo: 2, supplierBatch: "PA-77", coaReceived: true, pallets: [{ count: 1, qtyEach: 1000 }] }],
    });
    const lpn = (await c().lpns.findOne({ code: res.lpnCodes[0] }))!;
    const insp = (await c().inspections.findOne({ lotId: lpn.lotId }))!;
    await saveInspection(w.as.inspector, insp._id.toHexString(), {
      version: insp.version,
      packaging: { tearsHolesLeaks: true, moistureDamage: false, contamination: false, photoTaken: true },
    });
    await rejects(decideInspection(w.as.qcManager, insp._id.toHexString(), { decision: "REJECTED", password: PASSWORD }), "REASON");
    await decideInspection(w.as.qcManager, insp._id.toHexString(), { decision: "REJECTED", reason: "IBC leaking at the valve", password: PASSWORD });
    const lot = (await c().lots.findOne({ _id: lpn.lotId }))!;
    expect(lot.qcStatus).toBe("REJECTED");
    expect((await c().purchaseOrders.findOne({ _id: po._id }))!.lines[1].qtyRejected).toBe(1000);
    const task = (await c().tasks.findOne({ lpnId: lpn._id, type: "MOVE", status: "OPEN" }))!;
    expect(task.toLocationCode).toBe("REJ-CAGE-01");
    await rejects(moveLpn(w.as.operator, { lpnCode: lpn.code, toLocationCode: "DGB-ACID-01" }), "REJECT_ZONE_ONLY");
    await moveLpn(w.as.operator, { lpnCode: lpn.code, toLocationCode: "REJ-CAGE-01" });
    expect((await c().tasks.findOne({ _id: task._id }))!.status).toBe("DONE");
  });
});

describe("LPN control", () => {
  it("receives a pallet of bags to work with", async () => {
    const po = (await c().purchaseOrders.findOne({ poNumber: "DEMO-4500101" }))!;
    const bag = (await c().containerTypes.findOne({ code: "BAG25KG" }))!;
    const res = await receive(w.as.operator, {
      poId: po._id.toHexString(),
      deliveryNote: "DN-1",
      checks: { deliveryNoteMatch: true, productMatch: true, supplierMatch: true },
      lines: [{ poLineNo: 2, supplierBatch: "BA-1", coaReceived: true, pallets: [{ count: 2, qtyEach: 500, containerTypeId: bag._id.toHexString(), unitsEach: 20 }] }],
    });
    state.a = res.lpnCodes[0];
    state.b = res.lpnCodes[1];
    await moveLpn(w.as.operator, { lpnCode: state.a, toLocationCode: "QUA-GEN-02" });
    await moveLpn(w.as.operator, { lpnCode: state.b, toLocationCode: "QUA-GEN-02" });
  });

  it("splits and merges LPNs of the same batch", async () => {
    const child = await splitLpn(w.as.operator, { lpnCode: state.a, qty: 100 });
    expect(child.qty).toBe(100);
    expect(child.parentLpnId).toBeTruthy();
    expect(child.qcStatus).toBe("QUARANTINE"); // a split never escapes QC
    expect((await c().lpns.findOne({ code: state.a }))!.qty).toBe(400);
    await rejects(splitLpn(w.as.operator, { lpnCode: state.a, qty: 400 }), "BAD_QTY");
    const merged = await mergeLpns(w.as.operator, { fromCode: child.code, toCode: state.b });
    expect(merged.qty).toBe(600);
    expect((await c().lpns.findOne({ code: child.code }))!.status).toBe("EMPTY");
  });

  it("allows small adjustments; large ones need a manager", async () => {
    await rejects(adjustLpn(w.as.operator, { lpnCode: state.a, newQty: 390, reasonCode: "" }), "REASON");
    const small = await adjustLpn(w.as.operator, { lpnCode: state.a, newQty: 395, reasonCode: "WEIGH_CORRECTION" });
    expect(small.delta).toBe(-5);
    await rejects(adjustLpn(w.as.operator, { lpnCode: state.a, newQty: 300, reasonCode: "SPILLAGE" }), "APPROVAL_NEEDED");
    await adjustLpn(w.as.admin, { lpnCode: state.a, newQty: 300, reasonCode: "SPILLAGE", note: "Bag split on forklift" });
    expect((await c().lpns.findOne({ code: state.a }))!.qty).toBe(300);
  });

  it("runs a blind cycle count and posts the variances once approved", async () => {
    const count = await createCount(w.as.operator, { locationCodes: ["QUA-GEN-02"], blind: true });
    expect(count.lines.map((l) => l.lpnCode).sort()).toEqual([state.a, state.b].sort());
    await recordCount(w.as.operator, count._id.toHexString(), { locationCode: "QUA-GEN-02", lpnCode: state.a, countedQty: 290 });
    // state.b not counted: missing on submit.
    await submitCount(w.as.operator, count._id.toHexString());
    await rejects(approveCount(w.as.operator, count._id.toHexString()), "FORBIDDEN");
    const r = await approveCount(w.as.supervisor, count._id.toHexString());
    expect(r.adjustments).toBe(2);
    expect((await c().lpns.findOne({ code: state.a }))!.qty).toBe(290);
    expect((await c().lpns.findOne({ code: state.b }))!.status).toBe("EMPTY");
    const sum = await c()
      .txns.aggregate<{ t: number }>([{ $match: { lpnCode: state.a } }, { $group: { _id: null, t: { $sum: "$qtyDelta" } } }])
      .next();
    expect(Math.round(sum!.t * 1000) / 1000).toBe(290);
  });
});

describe("sampling logbook", () => {
  it("logs a retention sample with the INC_AU_DB number and a 2-year keep-until date", async () => {
    const lpn = (await c().lpns.findOne({ code: state.a }))!;
    const s = await takeSample(w.as.inspector, { lotId: lpn.lotId.toHexString(), type: "RETENTION", amount: 250, unit: "g" });
    expect(s.code).toMatch(/^INC_AU_DB_\d{4}$/);
    const years = (s.retainUntil.getTime() - s.createdAt.getTime()) / (365.25 * 86_400_000);
    expect(Math.round(years)).toBe(2);
    void ObjectId;
  });
});
