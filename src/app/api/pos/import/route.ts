import { route } from "@/lib/api";
import { DomainError } from "@/domain/context";
import { importPos, type PoImportRow } from "@/domain/purchase-orders";
import { readUpload, rowsToObjects } from "@/lib/csv";

/**
 * Upload a CSV or XLSX with one row per PO line. Columns (any order, case-insensitive):
 * PO Number, Supplier Code, Item Code, Qty, Order Date, ETA, Origin Country, Shipping Mode, Incoterms.
 */
export const POST = route(async ({ ctx }, req) => {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || !file.size) throw new DomainError("NO_FILE", "Choose a CSV or Excel file");
  if (file.size > 5_000_000) throw new DomainError("TOO_BIG", "The file is larger than 5 MB");
  const rows = rowsToObjects(await readUpload(file)).map(
    (r): PoImportRow => ({
      poNumber: String(r.ponumber ?? r.po ?? r.ponr ?? ""),
      supplierCode: String(r.suppliercode ?? r.supplier ?? ""),
      itemCode: String(r.itemcode ?? r.systemcode ?? r.item ?? ""),
      qty: Number(r.qty ?? r.quantity ?? 0),
      orderDate: (r.orderdate as string) || null,
      eta: (r.eta as string) || null,
      originCountry: (r.origincountry ?? r.origin) ? String(r.origincountry ?? r.origin) : null,
      shippingMode: r.shippingmode ? String(r.shippingmode).toUpperCase() : null,
      incoterms: r.incoterms ? String(r.incoterms) : null,
    }),
  );
  if (!rows.length) throw new DomainError("EMPTY", "The file has no rows under the header");
  return importPos(ctx, rows);
}, { perm: "po.manage" });
