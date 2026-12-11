import { notFound } from "next/navigation";
import { ObjectId } from "mongodb";
import { col } from "@/db/collections";
import { Action } from "@/components/forms";
import { SpecEditor } from "@/components/SpecEditor";
import { Card, fmt, PageHeader, Pill, Table } from "@/components/ui";
import { can } from "@/lib/auth/permissions";
import { pageCtxWith } from "@/lib/page";

export default async function SpecPage({ params }: { params: Promise<{ itemId: string }> }) {
  const ctx = await pageCtxWith(["qc.inspect", "qc.release", "spec.manage"]);
  const { itemId } = await params;
  if (!ObjectId.isValid(itemId)) notFound();
  const c = col(ctx.db);
  const item = await c.items.findOne({ _id: new ObjectId(itemId) });
  if (!item) notFound();
  const versions = await c.qcSpecs.find({ itemId: item._id }).sort({ version: -1 }).toArray();
  const draft = versions.find((v) => v.status === "DRAFT");
  const approved = versions.find((v) => v.status === "APPROVED");
  const base = draft ?? approved;
  const manage = can(ctx.user.role, "spec.manage");
  return (
    <>
      <PageHeader
        crumbs={[{ href: "/quality/specs", label: "Specifications" }]}
        title={item.name}
        subtitle={
          <>
            <span className="mono">{item.code}</span> · {item.type} · SG {item.specificGravity} {item.dataFlags.length > 0 && <Pill value={item.dataFlags.join("; ")} tone="warn" />}
          </>
        }
        actions={
          draft &&
          manage && (
            <Action
              label={`Approve draft v${draft.version}`}
              className="btn btn-primary"
              url={`/api/specs/${draft._id}/approve`}
              confirm={`Approve version ${draft.version}? It replaces ${approved ? `v${approved.version}` : "nothing"} for all new inspections.`}
            />
          )
        }
      />
      <div className="space-y-4">
        <Card title={draft ? `Draft v${draft.version}` : approved ? `Approved v${approved.version} (edit to create a new draft)` : "No specification yet"}>
          <SpecEditor
            key={base?._id.toHexString() ?? "new"}
            itemId={item._id.toHexString()}
            initial={base?.parameters ?? []}
            defaultTolerancePct={base?.defaultTolerancePct ?? 20}
            notes={base?.notes ?? ""}
            editable={manage}
          />
        </Card>
        <Card title="Version history" pad={false}>
          <Table head={["Version", "Status", "Effective from", "Approved by", "Parameters"]} empty="No versions">
            {versions.map((v) => (
              <tr key={v._id.toHexString()}>
                <td>v{v.version}</td>
                <td>
                  <Pill value={v.status} />
                </td>
                <td>{v.status === "DRAFT" ? "-" : fmt.date(v.effectiveFrom)}</td>
                <td>{v.approvedBy?.name ?? "-"}</td>
                <td className="text-[12px]">{v.parameters.map((p) => `${p.code}${p.target != null ? ` ${p.target}` : ""}`).join(", ")}</td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
    </>
  );
}
