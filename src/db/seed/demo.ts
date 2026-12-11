/**
 * Optional demo data so the whole flow can be shown end to end at the pilot site:
 * suppliers in each approval state, two customers, two blended products with recipes,
 * finished-goods items (20 L cans and 1000 L IBCs), and open purchase orders at every stage.
 *
 * Every code starts with DEMO- so it can be removed again with `npm run seed -- --remove-demo`.
 * Names are invented; they are not real companies.
 */
import { ObjectId, type Db } from "mongodb";
import { col } from "../collections";
import type { ItemDoc, PoStatus, QcSpecDoc, RecipeDoc, SiteDoc } from "../types";
import { createPo } from "@/domain/purchase-orders";
import { systemCtx } from "@/domain/system";

const DAY = 86_400_000;
const days = (n: number) => new Date(Date.now() + n * DAY).toISOString();

const SUPPLIERS = [
  { code: "DEMO-NORDIC", name: "DEMO Nordic Nutrients AS", country: "Norway", status: "APPROVED" as const },
  { code: "DEMO-PACMIN", name: "DEMO Pacific Mineral Co", country: "China", status: "APPROVED" as const },
  { code: "DEMO-ANDES", name: "DEMO Andes Salts SA", country: "Chile", status: "CONDITIONAL" as const },
  { code: "DEMO-QLDCHEM", name: "DEMO Queensland Chemicals Pty Ltd", country: "Australia", status: "APPROVED" as const },
  { code: "DEMO-NEWSUP", name: "DEMO New Supplier Ltd", country: "India", status: "PENDING" as const },
  { code: "DEMO-BLOCKED", name: "DEMO Blocked Trading Ltd", country: "Unknown", status: "BLOCKED" as const },
];

const CUSTOMERS = [
  { code: "DEMO-TABLE", name: "DEMO Tablelands Growers", country: "Australia", address: "Mareeba QLD" },
  { code: "DEMO-COAST", name: "DEMO Coastal Ag Distributors", country: "Australia", address: "Cairns QLD" },
];

interface ProductDef {
  bulk: { code: string; name: string; sg: number };
  fg: { code: string; name: string; container: string; packSize: number; unitsPerPallet: number }[];
  recipe: {
    code: string;
    name: string;
    batchSize: number;
    components: { itemCode: string; qty: number; tolerancePct: number; notes?: string }[];
    checks: { code: string; name: string; unit: string; lower?: number; upper?: number; expectedText?: string }[];
    instructions: string;
  };
}

const PRODUCTS: ProductDef[] = [
  {
    bulk: { code: "DEMO-BLK-CALBOR", name: "Cal-Boron foliar (bulk)", sg: 1.35 },
    fg: [
      { code: "DEMO-FG-CALBOR-20", name: "Cal-Boron foliar 20 L", container: "CAN20L", packSize: 20, unitsPerPallet: 40 },
      { code: "DEMO-FG-CALBOR-IBC", name: "Cal-Boron foliar 1000 L IBC", container: "IBC1000L", packSize: 1000, unitsPerPallet: 1 },
    ],
    recipe: {
      code: "DEMO-CALBOR",
      name: "Cal-Boron foliar",
      batchSize: 1000,
      components: [
        { itemCode: "AUS_0076", qty: 600, tolerancePct: 1, notes: "Dissolve in 500 L warm process water" },
        { itemCode: "D_BAP", qty: 30, tolerancePct: 2 },
        { itemCode: "L_PRO", qty: 1, tolerancePct: 5, notes: "Preservative: add last" },
      ],
      checks: [
        { code: "PH", name: "pH", unit: "", lower: 5.5, upper: 6.5 },
        { code: "SG", name: "Specific gravity", unit: "", lower: 1.3, upper: 1.4 },
        { code: "APPEARANCE", name: "Appearance", unit: "", expectedText: "Clear, colourless" },
      ],
      instructions: "Charge 500 L process water. Add calcium nitrate under agitation, then boric acid. Make up to volume, add Proxel last. Mix 30 min before sampling.",
    },
  },
  {
    bulk: { code: "DEMO-BLK-NPK", name: "NPK 6-4-8 liquid (bulk)", sg: 1.25 },
    fg: [{ code: "DEMO-FG-NPK-20", name: "NPK 6-4-8 liquid 20 L", container: "CAN20L", packSize: 20, unitsPerPallet: 40 }],
    recipe: {
      code: "DEMO-NPK",
      name: "NPK 6-4-8 liquid",
      batchSize: 1000,
      components: [
        { itemCode: "D_PNP", qty: 180, tolerancePct: 1 },
        { itemCode: "AUS_0162", qty: 80, tolerancePct: 1 },
        { itemCode: "D_URPG", qty: 100, tolerancePct: 1 },
        { itemCode: "L_PRO", qty: 1, tolerancePct: 5 },
      ],
      checks: [
        { code: "PH", name: "pH", unit: "", lower: 4.5, upper: 5.5 },
        { code: "SG", name: "Specific gravity", unit: "", lower: 1.2, upper: 1.3 },
        { code: "APPEARANCE", name: "Appearance", unit: "", expectedText: "Clear, pale yellow" },
      ],
      instructions: "Charge 600 L process water. Add potassium nitrate, MKP and urea in that order. Make up to volume, add Proxel last.",
    },
  },
];

const POS: {
  poNumber: string;
  supplier: string;
  status: PoStatus;
  eta: number;
  mode: "SEA" | "AIR" | "ROAD";
  incoterms: string;
  lines: [string, number][];
  milestones?: string[];
}[] = [
  { poNumber: "DEMO-4500101", supplier: "DEMO-NORDIC", status: "ARRIVED", eta: 0, mode: "SEA", incoterms: "CIF", lines: [["AUS_0076", 20000], ["D_BAP", 2000]], milestones: ["CONFIRMED", "SHIPPED", "AT_PORT", "CUSTOMS_CLEARED", "ARRIVED"] },
  { poNumber: "DEMO-4500102", supplier: "DEMO-QLDCHEM", status: "ARRIVED", eta: 0, mode: "ROAD", incoterms: "DAP", lines: [["L_PRO", 200], ["L_PHA", 1000], ["D_PHF", 500]], milestones: ["CONFIRMED", "ARRIVED"] },
  { poNumber: "DEMO-4500103", supplier: "DEMO-PACMIN", status: "IN_TRANSIT", eta: 18, mode: "SEA", incoterms: "CFR", lines: [["TMP_ZSMP", 3000], ["AUS_0080", 10000], ["D_MSP", 2000]], milestones: ["CONFIRMED", "SHIPPED"] },
  { poNumber: "DEMO-4500104", supplier: "DEMO-ANDES", status: "AT_PORT", eta: -2, mode: "SEA", incoterms: "CIF", lines: [["D_PNP", 25000]], milestones: ["CONFIRMED", "SHIPPED", "AT_PORT"] },
  { poNumber: "DEMO-4500105", supplier: "DEMO-PACMIN", status: "CUSTOMS", eta: -5, mode: "SEA", incoterms: "CFR", lines: [["AUS_0162", 8000], ["D_URPG", 12000]], milestones: ["CONFIRMED", "SHIPPED", "AT_PORT", "CUSTOMS"] },
  { poNumber: "DEMO-4500106", supplier: "DEMO-QLDCHEM", status: "CONFIRMED", eta: 4, mode: "ROAD", incoterms: "DAP", lines: [["AUS_0264", 1000], ["L_MEA", 400]], milestones: ["CONFIRMED"] },
  { poNumber: "DEMO-4500107", supplier: "DEMO-NORDIC", status: "OPEN", eta: 45, mode: "SEA", incoterms: "CIF", lines: [["D_CNP", 15000], ["AUS_0076", 20000]] },
  { poNumber: "DEMO-4500108", supplier: "DEMO-ANDES", status: "OPEN", eta: 60, mode: "SEA", incoterms: "FOB", lines: [["D_PSP", 10000], ["D_PCGP", 10000]] },
];

const MILESTONE_STATUS: Record<string, PoStatus> = {
  CONFIRMED: "CONFIRMED",
  SHIPPED: "IN_TRANSIT",
  AT_PORT: "AT_PORT",
  CUSTOMS: "CUSTOMS",
  CUSTOMS_CLEARED: "CUSTOMS",
  ARRIVED: "ARRIVED",
};

export async function seedDemo(db: Db) {
  const c = col(db);
  const now = new Date();
  const report = { suppliers: 0, customers: 0, items: 0, recipes: 0, pos: 0 };
  const site = (await c.sites.findOne({ isPilot: true })) as SiteDoc | null;
  if (!site) throw new Error("Run the base seed first: no pilot site");
  const itemByCode = async (code: string) => {
    const it = await c.items.findOne({ code });
    if (!it) throw new Error(`Demo data needs item ${code}`);
    return it;
  };

  for (const s of SUPPLIERS) {
    const res = await c.suppliers.updateOne(
      { code: s.code },
      {
        $setOnInsert: {
          ...s,
          qualifiedAt: s.status === "APPROVED" ? new Date(now.getTime() - 400 * DAY) : null,
          coaRequired: true,
          approvedItemIds: [],
          contact: { name: "Demo contact" },
          notes: "Demo data",
          active: true,
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true },
    );
    report.suppliers += res.upsertedCount;
  }
  for (const cu of CUSTOMERS) {
    const res = await c.customers.updateOne({ code: cu.code }, { $setOnInsert: { ...cu, active: true, createdAt: now, updatedAt: now } }, { upsert: true });
    report.customers += res.upsertedCount;
  }

  for (const p of PRODUCTS) {
    const bulkBase: Omit<ItemDoc, "_id"> = {
      code: p.bulk.code,
      name: p.bulk.name,
      type: "BULK",
      baseUom: "L",
      specificGravity: p.bulk.sg,
      financialCode: null,
      qcRequired: true,
      shelfLifeDays: 730,
      retestDays: null,
      dgGroup: "GENERAL", // diluted blends: set from the product SDS
      dgClass: null,
      unNumber: null,
      packingGroup: null,
      storageNotes: null,
      reorderPoint: null,
      defaultContainerTypeId: null,
      dataFlags: [],
      active: true,
      createdAt: now,
      updatedAt: now,
    };
    const bulkRes = await c.items.findOneAndUpdate({ code: p.bulk.code }, { $setOnInsert: bulkBase }, { upsert: true, returnDocument: "after", includeResultMetadata: true });
    const bulk = bulkRes.value!;
    if (bulkRes.lastErrorObject?.upserted) report.items++;

    for (const f of p.fg) {
      const ct = await c.containerTypes.findOne({ code: f.container });
      const res = await c.items.updateOne(
        { code: f.code },
        {
          $setOnInsert: {
            ...bulkBase,
            code: f.code,
            name: f.name,
            type: "FG",
            baseUom: "EA",
            specificGravity: p.bulk.sg,
            bulkItemId: bulk._id,
            containerTypeId: ct?._id ?? null,
            defaultContainerTypeId: ct?._id ?? null,
            packSize: f.packSize,
            unitsPerPallet: f.unitsPerPallet,
            reorderPoint: f.packSize === 20 ? 80 : 4,
          },
        },
        { upsert: true },
      );
      report.items += res.upsertedCount;
      const fg = await itemByCode(f.code);
      if (!(await c.qcSpecs.findOne({ itemId: fg._id }))) {
        const spec: QcSpecDoc = {
          _id: new ObjectId(),
          itemId: fg._id,
          itemCode: fg.code,
          version: 1,
          status: "APPROVED",
          defaultTolerancePct: 20,
          parameters: p.recipe.checks.map((ch) =>
            ch.expectedText
              ? { code: ch.code, name: ch.name, unit: ch.unit, kind: "TEXT", expectedText: ch.expectedText }
              : { code: ch.code, name: ch.name, unit: ch.unit, kind: "RANGE", lower: ch.lower ?? null, upper: ch.upper ?? null, expectedText: `${ch.lower} - ${ch.upper}` },
          ),
          effectiveFrom: now,
          approvedBy: null,
          notes: "Demo finished-goods release spec",
          createdAt: now,
          updatedAt: now,
        };
        await c.qcSpecs.insertOne(spec);
      }
    }

    if (!(await c.recipes.findOne({ code: p.recipe.code }))) {
      const components = [];
      for (const [i, comp] of p.recipe.components.entries()) {
        const it = await itemByCode(comp.itemCode);
        components.push({ seq: (i + 1) * 10, itemId: it._id, itemCode: it.code, itemName: it.name, qty: comp.qty, uom: it.baseUom, tolerancePct: comp.tolerancePct, notes: comp.notes });
      }
      const recipe: RecipeDoc = {
        _id: new ObjectId(),
        code: p.recipe.code,
        name: p.recipe.name,
        productItemId: bulk._id,
        productItemCode: bulk.code,
        version: 1,
        status: "APPROVED",
        batchSize: p.recipe.batchSize,
        batchUom: "L",
        components,
        checks: p.recipe.checks.map((ch) => ({ code: ch.code, name: ch.name, unit: ch.unit, lower: ch.lower ?? null, upper: ch.upper ?? null, expectedText: ch.expectedText ?? null })),
        instructions: p.recipe.instructions,
        approvedBy: null,
        createdAt: now,
        updatedAt: now,
      };
      await c.recipes.insertOne(recipe);
      report.recipes++;
    }
  }

  // Approved items per supplier, from the POs below.
  for (const po of POS) {
    const ids = [];
    for (const [code] of po.lines) ids.push((await itemByCode(code))._id);
    await c.suppliers.updateOne({ code: po.supplier }, { $addToSet: { approvedItemIds: { $each: ids } } });
  }

  const ctx = systemCtx(db, site);
  for (const po of POS) {
    if (await c.purchaseOrders.findOne({ siteId: site._id, poNumber: po.poNumber })) continue;
    const supplier = await c.suppliers.findOne({ code: po.supplier });
    const lines = [];
    for (const [code, qty] of po.lines) lines.push({ itemId: (await itemByCode(code))._id.toHexString(), qty });
    const orderDays = Math.min(po.eta - 30, -10);
    const doc = await createPo(ctx, {
      poNumber: po.poNumber,
      supplierId: supplier!._id.toHexString(),
      orderDate: days(orderDays),
      eta: days(po.eta),
      etd: po.mode === "SEA" ? days(po.eta - 28) : null,
      incoterms: po.incoterms,
      shippingMode: po.mode,
      reference: "Demo order",
      lines,
    });
    // Back-fill the shipping milestones so the board shows realistic history.
    const milestones = (po.milestones ?? []).map((type, i, all) => ({
      type,
      at: new Date(Math.min(Date.now(), Date.now() + (orderDays + ((po.eta - orderDays) * (i + 1)) / (all.length + 1)) * DAY)),
      by: "System",
      ...(type === "SHIPPED" ? { note: "Vessel departed" } : {}),
    }));
    const status = po.milestones?.length ? MILESTONE_STATUS[po.milestones[po.milestones.length - 1]] : "OPEN";
    await c.purchaseOrders.updateOne({ _id: doc._id }, { $push: { milestones: { $each: milestones } }, $set: { status }, $inc: { version: 1 } });
    report.pos++;
  }

  await c.migrations.updateOne({ _id: "seed:demo" }, { $set: { appliedAt: now, description: `Demo data: ${JSON.stringify(report)}` } }, { upsert: true });
  return report;
}

/**
 * Removes the demo set. Purchase orders, items and partners that have been used (receipts,
 * lots, production or sales orders) are kept, because the ledger and audit trail point at them.
 */
export async function removeDemo(db: Db) {
  const c = col(db);
  const demo = /^DEMO-/;
  const kept: string[] = [];
  const pos = await c.purchaseOrders.find({ poNumber: demo }).toArray();
  for (const po of pos) {
    if (await c.receipts.findOne({ poId: po._id })) kept.push(po.poNumber);
    else await c.purchaseOrders.deleteOne({ _id: po._id });
  }
  const recipes = await c.recipes.find({ code: demo }).toArray();
  for (const r of recipes) {
    if (await c.productionOrders.findOne({ recipeId: r._id })) kept.push(r.code);
    else await c.recipes.deleteOne({ _id: r._id });
  }
  const items = await c.items.find({ code: demo }).toArray();
  for (const it of items) {
    if ((await c.lots.findOne({ itemId: it._id })) || (await c.recipes.findOne({ productItemId: it._id }))) kept.push(it.code);
    else {
      await c.qcSpecs.deleteMany({ itemId: it._id });
      await c.items.deleteOne({ _id: it._id });
    }
  }
  for (const s of await c.suppliers.find({ code: demo }).toArray()) {
    if (await c.purchaseOrders.findOne({ supplierId: s._id })) kept.push(s.code);
    else await c.suppliers.deleteOne({ _id: s._id });
  }
  for (const cu of await c.customers.find({ code: demo }).toArray()) {
    if (await c.salesOrders.findOne({ customerId: cu._id })) kept.push(cu.code);
    else await c.customers.deleteOne({ _id: cu._id });
  }
  await c.migrations.deleteOne({ _id: "seed:demo" });
  return { kept };
}
