import { Upload } from "@/components/Upload";
import { Card, PageHeader } from "@/components/ui";
import { pageCtxWith } from "@/lib/page";

export const metadata = { title: "Import purchase orders" };

export default async function ImportPos() {
  await pageCtxWith("po.manage");
  return (
    <>
      <PageHeader crumbs={[{ href: "/orders", label: "Open orders" }]} title="Import purchase orders" subtitle="From an ERP export: one row per PO line. Lines with the same PO number become one PO." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Upload">
          <Upload url="/api/pos/import" accept=".csv,.xlsx" label="Import" />
        </Card>
        <Card title="Columns">
          <table className="tbl">
            <thead>
              <tr>
                <th>Column</th>
                <th>Example</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["PO Number *", "4500123"],
                ["Supplier Code *", "DEMO-NORDIC"],
                ["Item Code *", "AUS_0076"],
                ["Qty *", "20000 (in the item's unit: kg or L)"],
                ["Order Date", "2026-12-01"],
                ["ETA", "2027-01-15"],
                ["Origin Country", "Norway"],
                ["Shipping Mode", "SEA, AIR, ROAD or RAIL"],
                ["Incoterms", "CIF"],
              ].map(([a, b]) => (
                <tr key={a}>
                  <td className="font-semibold">{a}</td>
                  <td className="mono">{b}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-[12px] text-ink-600">POs that already exist are skipped, never overwritten. Unknown suppliers or items are reported by row.</p>
        </Card>
      </div>
    </>
  );
}
