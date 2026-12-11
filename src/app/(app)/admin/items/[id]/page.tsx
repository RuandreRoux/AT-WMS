import Link from "next/link";
import { notFound } from "next/navigation";
import { ObjectId } from "mongodb";
import { col } from "@/db/collections";
import { DG_GROUPS, ITEM_TYPES, UOMS } from "@/db/types";
import { InlineForm } from "@/components/forms";
import { Card, PageHeader, Pill } from "@/components/ui";
import { pageCtxWith } from "@/lib/page";

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await pageCtxWith("master.manage");
  const { id } = await params;
  if (!ObjectId.isValid(id)) notFound();
  const c = col(ctx.db);
  const item = await c.items.findOne({ _id: new ObjectId(id) });
  if (!item) notFound();
  const [bulks, containers, spec] = await Promise.all([
    c.items.find({ type: "BULK", active: true }).sort({ name: 1 }).toArray(),
    c.containerTypes.find({ active: true }).sort({ code: 1 }).toArray(),
    c.qcSpecs.findOne({ itemId: item._id, status: "APPROVED" }),
  ]);
  const n = (v?: number | null) => v ?? "";
  return (
    <>
      <PageHeader
        crumbs={[{ href: "/admin/items", label: "Items" }]}
        title={item.name}
        subtitle={
          <>
            <span className="mono">{item.code}</span> · {item.type} · {spec ? `spec v${spec.version}` : "no approved spec"} · <Link className="link" href={`/quality/specs/${item._id}`}>specification</Link>
          </>
        }
      />
      {item.dataFlags.length > 0 && (
        <div className="mb-4 rounded-lg bg-[#fdf1dc] p-3 text-[13px] text-[#8a5800]">
          <b>Flagged on import:</b> {item.dataFlags.join("; ")}. Fix the data, then tick &quot;Clear flags&quot; below.
        </div>
      )}
      <Card>
        <InlineForm
          url={`/api/admin/items/${item._id}`}
          method="PATCH"
          columns={3}
          success="Saved"
          fields={[
            { name: "name", label: "Name", type: "text", required: true, defaultValue: item.name },
            { name: "type", label: "Type", type: "select", options: ITEM_TYPES.map((t) => ({ value: t, label: t })), defaultValue: item.type },
            { name: "baseUom", label: "Base unit", type: "select", options: UOMS.map((u) => ({ value: u, label: u })), defaultValue: item.baseUom },
            { name: "specificGravity", label: "Specific gravity", type: "number", step: "any", defaultValue: item.specificGravity },
            { name: "financialCode", label: "Financial code", type: "text", defaultValue: item.financialCode ?? "" },
            { name: "qcRequired", label: "QC required before use", type: "checkbox", defaultValue: item.qcRequired },
            { name: "shelfLifeDays", label: "Shelf life (days)", type: "number", min: 0, defaultValue: n(item.shelfLifeDays) },
            { name: "retestDays", label: "Retest after (days)", type: "number", min: 0, defaultValue: n(item.retestDays) },
            { name: "reorderPoint", label: "Reorder point", type: "number", min: 0, step: "any", defaultValue: n(item.reorderPoint) },
            { name: "dgGroup", label: "Storage group (DG)", type: "select", options: DG_GROUPS.map((g) => ({ value: g, label: g })), defaultValue: item.dgGroup },
            { name: "dgClass", label: "DG class", type: "text", defaultValue: item.dgClass ?? "" },
            { name: "unNumber", label: "UN number", type: "text", defaultValue: item.unNumber ?? "" },
            { name: "packingGroup", label: "Packing group", type: "text", defaultValue: item.packingGroup ?? "" },
            { name: "storageNotes", label: "Storage notes", type: "text", defaultValue: item.storageNotes ?? "" },
            { name: "containerTypeId", label: "Default packaging", type: "select", options: containers.map((x) => ({ value: x._id.toHexString(), label: x.name })), defaultValue: item.containerTypeId?.toHexString() ?? "" },
            ...(item.type === "FG"
              ? ([
                  { name: "bulkItemId", label: "Filled from (bulk)", type: "select", required: true, options: bulks.map((b) => ({ value: b._id.toHexString(), label: `${b.code} ${b.name}` })), defaultValue: item.bulkItemId?.toHexString() ?? "" },
                  { name: "packSize", label: "Pack size (bulk unit per container)", type: "number", step: "any", required: true, defaultValue: n(item.packSize) },
                  { name: "unitsPerPallet", label: "Containers per pallet", type: "number", min: 1, defaultValue: n(item.unitsPerPallet) },
                ] as const)
              : []),
            { name: "active", label: "Active", type: "checkbox", defaultValue: item.active },
            ...(item.dataFlags.length ? ([{ name: "clearFlags", label: "Clear import flags", type: "checkbox", defaultValue: false }] as const) : []),
          ]}
        />
        {!item.active && <Pill value="INACTIVE" tone="muted" />}
      </Card>
    </>
  );
}
