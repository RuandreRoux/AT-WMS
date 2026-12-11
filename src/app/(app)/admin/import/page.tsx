import Link from "next/link";
import { Upload } from "@/components/Upload";
import { Card, PageHeader } from "@/components/ui";
import { can } from "@/lib/auth/permissions";
import { pageCtxWith } from "@/lib/page";
import { AdminTabs } from "../AdminTabs";

export const metadata = { title: "Import" };

export default async function Import() {
  const ctx = await pageCtxWith(["master.manage", "spec.manage", "po.manage"]);
  const role = ctx.user.role;
  return (
    <>
      <PageHeader title="Import" subtitle="Bring master data and orders in from Excel." />
      <AdminTabs current="/admin/import" />
      <div className="grid gap-4 lg:grid-cols-2">
        {can(role, "spec.manage") && (
          <Card title="Raw materials and specs (QC-INC workbook)">
            <p className="mb-3 text-[13px] text-ink-600">
              Upload the Incoming QC workbook. The <span className="mono">RAW_DETAILS</span> sheet is read: new items are created with an approved spec; where nutrient targets, pH range,
              SG or colours changed, a new <b>draft</b> spec version is created for a QC manager to approve. Codes that look wrong are flagged for cleanup.
            </p>
            <Upload url="/api/admin/import-raw" accept=".xlsx" label="Import RAW_DETAILS" />
          </Card>
        )}
        {can(role, "po.manage") && (
          <Card title="Purchase orders">
            <p className="mb-3 text-[13px] text-ink-600">CSV or Excel export from the ERP, one row per PO line.</p>
            <Link className="btn btn-ghost" href="/orders/import">
              Go to PO import
            </Link>
          </Card>
        )}
      </div>
    </>
  );
}
