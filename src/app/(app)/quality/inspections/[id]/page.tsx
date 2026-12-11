import Link from "next/link";
import { notFound } from "next/navigation";
import { ObjectId } from "mongodb";
import { Printer } from "lucide-react";
import { col } from "@/db/collections";
import { Action } from "@/components/forms";
import { InspectionForm } from "@/components/InspectionForm";
import { Card, fmt, KV, PageHeader, Pill } from "@/components/ui";
import { can } from "@/lib/auth/permissions";
import { pageCtxWith } from "@/lib/page";

export default async function InspectionPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await pageCtxWith(["qc.inspect", "qc.release", "hold.manage"]);
  const { id } = await params;
  if (!ObjectId.isValid(id)) notFound();
  const c = col(ctx.db);
  const insp = await c.inspections.findOne({ _id: new ObjectId(id), siteId: ctx.site._id });
  if (!insp) notFound();
  const [lot, attachments, sample, lpnCount, retention] = await Promise.all([
    c.lots.findOne({ _id: insp.lotId }),
    c.attachments.find({ $or: [{ entityType: "INSPECTION", entityId: insp._id }, { entityType: "LOT", entityId: insp.lotId }] }).sort({ createdAt: 1 }).toArray(),
    insp.sampleId ? c.samples.findOne({ _id: insp.sampleId }) : null,
    c.lpns.countDocuments({ lotId: insp.lotId, status: { $nin: ["CONSUMED", "SHIPPED", "EMPTY", "VOID"] } }),
    c.locations.find({ siteId: ctx.site._id, type: "RETENTION", active: true }).toArray(),
  ]);
  const role = ctx.user.role;
  const tz = ctx.site.timezone;
  return (
    <>
      <PageHeader
        crumbs={[{ href: "/quality", label: "Quality" }]}
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span className="mono">{insp.code}</span> <Pill value={insp.status} /> {insp.decision && <Pill value={insp.decision} />}
          </span>
        }
        subtitle={`${insp.type === "INCOMING" ? "Incoming raw material inspection (QC-INC)" : `${insp.type.replace("_", " ").toLowerCase()} inspection`} · ${insp.itemName}`}
        actions={
          <>
            {!sample && can(role, "qc.inspect") && (
              <Action
                label="Record sample"
                url="/api/samples"
                title="Sampling logbook"
                submitLabel="Record sample"
                body={{ lotId: insp.lotId.toHexString(), inspectionId: insp._id.toHexString() }}
                intro="Retention samples are kept for 2 years from today, then flagged for disposal."
                fields={[
                  { name: "type", label: "Type", type: "select", required: true, defaultValue: "RETENTION", options: [{ value: "RETENTION", label: "Retention sample" }, { value: "TEST", label: "Test sample" }] },
                  { name: "amount", label: "Amount", type: "number", required: true, step: "any", min: 0 },
                  { name: "unit", label: "Unit", type: "select", required: true, defaultValue: insp.uom === "L" ? "mL" : "g", options: ["g", "kg", "mL", "L"].map((u) => ({ value: u, label: u })) },
                  { name: "locationId", label: "Stored at", type: "select", options: retention.map((l) => ({ value: l._id.toHexString(), label: `${l.code} ${l.name}` })), defaultValue: retention[0]?._id.toHexString() },
                ]}
                success="Sample {code} recorded. Print its label from Labels."
              />
            )}
            <a className="btn btn-ghost" href={`/print/inspection/${insp._id}`} target="_blank" rel="noreferrer">
              <Printer size={15} /> Print form
            </a>
          </>
        }
      />
      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <Card>
          <InspectionForm
            id={insp._id.toHexString()}
            version={insp.version}
            type={insp.type}
            completed={insp.status === "COMPLETED"}
            delivery={insp.delivery}
            packaging={insp.packaging}
            results={insp.results}
            comments={insp.comments ?? ""}
            canInspect={can(role, "qc.inspect")}
            canRelease={can(role, "qc.release")}
            canConcede={can(role, "qc.concession")}
            attachments={attachments.map((a) => ({ id: a._id.toHexString(), url: a.url, fileName: a.fileName, kind: a.kind }))}
            lotId={insp.lotId.toHexString()}
          />
        </Card>
        <div className="space-y-4">
          <Card title="Batch">
            <KV
              items={[
                ["AT batch", lot ? <Link key="l" className="link mono" href={`/inventory/lots/${lot._id}`}>{lot.code}</Link> : insp.lotCode],
                ["QC status", <Pill key="q" value={lot?.qcStatus} />],
                ["Item", `${insp.itemName} (${insp.itemCode})`],
                ["Supplier", insp.supplierName],
                ["Supplier batch", <span key="sb" className="mono">{insp.supplierBatch}</span>],
                ["PO", insp.poNumber],
                ["GRN", insp.receiptCode],
                ["Quantity", `${fmt.qty(insp.qty, insp.uom)} in ${lpnCount} LPN${lpnCount === 1 ? "" : "s"}`],
                ["Mfg / expiry", `${fmt.date(lot?.mfgDate, tz)} / ${fmt.date(lot?.expiryDate, tz)}`],
                ["COA received", lot?.coaReceived ? "Yes" : "No"],
                ["Spec", insp.specVersion ? `version ${insp.specVersion}` : "none"],
                ["Sample", sample ? <span key="s" className="mono">{sample.code}</span> : "not yet taken"],
              ]}
            />
          </Card>
          <Card title="Sign-off">
            <KV
              items={[
                ["Inspected by", insp.inspectedBy ? `${insp.inspectedBy.name}, ${fmt.dateTime(insp.inspectedBy.at, tz)}` : "-"],
                ["Decision by", insp.decidedBy ? `${insp.decidedBy.name}, ${fmt.dateTime(insp.decidedBy.at, tz)} (password signature)` : "-"],
                ["Decision", insp.decision ? <Pill key="d" value={insp.decision} /> : "-"],
                [insp.decision === "RELEASED" ? "Concession" : "Reason", insp.concessionReason],
                ["Failed checks", insp.failures.length ? insp.failures.join("; ") : null],
              ]}
            />
          </Card>
        </div>
      </div>
    </>
  );
}
