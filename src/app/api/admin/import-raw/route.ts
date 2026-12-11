import { DomainError } from "@/domain/context";
import { importRawDetails } from "@/domain/raw-import";
import { route } from "@/lib/api";
import { readUpload } from "@/lib/csv";

/** Imports the RAW_DETAILS sheet of the QC-INC workbook: new items, and new spec drafts where limits changed. */
export const POST = route(async ({ ctx }, req) => {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || !file.size) throw new DomainError("NO_FILE", "Choose the QC-INC workbook (.xlsx)");
  if (file.size > 10_000_000) throw new DomainError("TOO_BIG", "The file is larger than 10 MB");
  const sheet = String(form?.get("sheet") || "RAW_DETAILS");
  const rows = await readUpload(file, sheet);
  return importRawDetails(ctx, rows as never);
}, { perm: "spec.manage" });
