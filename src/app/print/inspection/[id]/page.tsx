import { notFound } from "next/navigation";
import { ObjectId } from "mongodb";
import { col } from "@/db/collections";
import { fmt } from "@/components/ui";
import { PrintButton } from "@/components/PrintButton";
import { pageCtx } from "@/lib/page";

const yn = (v: boolean | null | undefined) => (v === true ? "Yes" : v === false ? "No" : "-");

/** The completed QC-INC form, laid out like the paper/Excel original, for the QC file. */
export default async function PrintInspection({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await pageCtx();
  const { id } = await params;
  if (!ObjectId.isValid(id)) notFound();
  const c = col(ctx.db);
  const i = await c.inspections.findOne({ _id: new ObjectId(id), siteId: ctx.site._id });
  if (!i) notFound();
  const lot = await c.lots.findOne({ _id: i.lotId });
  const tz = ctx.site.timezone;
  return (
    <div className="doc-page">
      <div className="no-print mb-4">
        <PrintButton />
      </div>
      <h1>Incoming Quality Control: {i.code}</h1>
      <p>
        Form QC-INC-{ctx.site.code} · {ctx.site.name} · printed {fmt.dateTime(new Date(), tz)}
      </p>
      <table>
        <tbody>
          <tr>
            <th>Date received</th>
            <td>{fmt.date(lot?.receivedAt, tz)}</td>
            <th>Supplier</th>
            <td>{i.supplierName}</td>
          </tr>
          <tr>
            <th>Product</th>
            <td>
              {i.itemName} ({i.itemCode})
            </td>
            <th>PO number</th>
            <td>{i.poNumber}</td>
          </tr>
          <tr>
            <th>Supplier batch</th>
            <td>{i.supplierBatch}</td>
            <th>AT batch</th>
            <td>{i.lotCode}</td>
          </tr>
          <tr>
            <th>Quantity</th>
            <td>{fmt.qty(i.qty, i.uom)}</td>
            <th>Sample</th>
            <td>{i.sampleCode ?? "-"}</td>
          </tr>
        </tbody>
      </table>
      {i.type === "INCOMING" && (
        <>
          <h2>Delivery and identification</h2>
          <table>
            <tbody>
              <tr>
                <th>Delivery note matches</th>
                <td>{yn(i.delivery.deliveryNoteMatch)}</td>
                <th>Product name matches</th>
                <td>{yn(i.delivery.productMatch)}</td>
                <th>Supplier name matches</th>
                <td>{yn(i.delivery.supplierMatch)}</td>
              </tr>
            </tbody>
          </table>
          <h2>Packaging integrity</h2>
          <table>
            <tbody>
              <tr>
                <th>Tears / holes / leaks</th>
                <td>{yn(i.packaging.tearsHolesLeaks)}</td>
                <th>Moisture damage</th>
                <td>{yn(i.packaging.moistureDamage)}</td>
              </tr>
              <tr>
                <th>Contamination</th>
                <td>{yn(i.packaging.contamination)}</td>
                <th>Photograph taken</th>
                <td>{yn(i.packaging.photoTaken)}</td>
              </tr>
            </tbody>
          </table>
        </>
      )}
      <h2>Analysis (spec v{i.specVersion ?? "-"})</h2>
      <table>
        <thead>
          <tr>
            <th>Parameter</th>
            <th>Spec</th>
            <th>Lower</th>
            <th>Upper</th>
            <th>COA</th>
            <th>Measured / observed</th>
            <th>Match</th>
          </tr>
        </thead>
        <tbody>
          {i.results.map((r) => (
            <tr key={r.code}>
              <td>{r.name}</td>
              <td>{r.kind === "TEXT" ? r.expectedText : r.target ?? "-"}</td>
              <td>{r.lower ?? "-"}</td>
              <td>{r.upper ?? "-"}</td>
              <td>{r.coaValue ?? "-"}</td>
              <td>{r.kind === "TEXT" ? r.observedText ?? "-" : r.measuredValue ?? "-"}</td>
              <td>{r.pass === null ? "-" : r.pass ? "Yes" : "NO"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>Decision</h2>
      <table>
        <tbody>
          <tr>
            <th>Outcome</th>
            <td>{i.outcome}</td>
            <th>Status</th>
            <td>{i.decision ?? "Pending"}</td>
          </tr>
          <tr>
            <th>Inspected by</th>
            <td>{i.inspectedBy ? `${i.inspectedBy.name}, ${fmt.dateTime(i.inspectedBy.at, tz)}` : "-"}</td>
            <th>Released / decided by</th>
            <td>{i.decidedBy ? `${i.decidedBy.name}, ${fmt.dateTime(i.decidedBy.at, tz)} (e-signature)` : "-"}</td>
          </tr>
          {i.concessionReason && (
            <tr>
              <th>{i.decision === "RELEASED" ? "Concession" : "Reason"}</th>
              <td colSpan={3}>{i.concessionReason}</td>
            </tr>
          )}
          {i.failures.length > 0 && (
            <tr>
              <th>Failed checks</th>
              <td colSpan={3}>{i.failures.join("; ")}</td>
            </tr>
          )}
          <tr>
            <th>Comments</th>
            <td colSpan={3}>{i.comments ?? ""}</td>
          </tr>
        </tbody>
      </table>
      <p style={{ fontSize: "9pt" }}>All must match to change status to RELEASED. Retention samples are kept for 2 years.</p>
    </div>
  );
}
