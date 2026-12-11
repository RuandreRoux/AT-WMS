import { ObjectId } from "mongodb";
import { col } from "@/db/collections";
import type { AttachmentDoc } from "@/db/types";
import { audit, DomainError, stamp } from "@/domain/context";
import { fail, route } from "@/lib/api";

const KINDS = ["COA", "PHOTO", "DOCUMENT"] as const;
const ENTITIES = ["LOT", "INSPECTION", "RECEIPT", "SHIPMENT", "PRODUCTION_ORDER"] as const;
const TYPES = /^(application\/pdf|image\/(jpeg|png|webp|heic|heif))$/;
const MAX = 15 * 1024 * 1024;

/** Uploads a COA or photo to Vercel Blob and records it against a batch, inspection or shipment. */
export const POST = route(async ({ ctx }, req) => {
  // A Blob store connected on Vercel sets BLOB_STORE_ID (OIDC auth); older connections and local
  // development use BLOB_READ_WRITE_TOKEN. @vercel/blob picks up whichever is present.
  if (!process.env.BLOB_STORE_ID && !process.env.BLOB_READ_WRITE_TOKEN) {
    return fail(501, "File storage is not set up yet: connect a Vercel Blob store to the project and redeploy", "NO_STORAGE");
  }
  const form = await req.formData();
  const file = form.get("file");
  const kind = String(form.get("kind") ?? "DOCUMENT") as AttachmentDoc["kind"];
  const entityType = String(form.get("entityType") ?? "") as AttachmentDoc["entityType"];
  const entityId = String(form.get("entityId") ?? "");
  if (!(file instanceof File) || !file.size) throw new DomainError("NO_FILE", "Choose a file");
  if (file.size > MAX) throw new DomainError("TOO_BIG", "Files must be 15 MB or smaller");
  if (!TYPES.test(file.type)) throw new DomainError("FILE_TYPE", "Upload a PDF or a photo (JPEG, PNG, WebP, HEIC)");
  if (!KINDS.includes(kind) || !ENTITIES.includes(entityType) || !ObjectId.isValid(entityId)) throw new DomainError("BAD_TARGET", "Unknown attachment target");

  const { put } = await import("@vercel/blob");
  const safe = file.name.replace(/[^\w.\-]+/g, "_").slice(-80);
  const blob = await put(`${ctx.site.code}/${entityType.toLowerCase()}/${entityId}/${safe}`, file, { access: "public", addRandomSuffix: true, contentType: file.type });
  const doc: AttachmentDoc = {
    _id: new ObjectId(),
    siteId: ctx.site._id,
    kind,
    entityType,
    entityId: new ObjectId(entityId),
    fileName: file.name.slice(0, 200),
    contentType: file.type,
    size: file.size,
    url: blob.url,
    uploadedBy: stamp(ctx),
    createdAt: new Date(),
  };
  const c = col(ctx.db);
  await c.attachments.insertOne(doc);
  if (entityType === "INSPECTION") await c.inspections.updateOne({ _id: doc.entityId }, { $push: { attachmentIds: doc._id } });
  await audit(ctx, { action: "ATTACHMENT_ADDED", entityType, entityId: doc.entityId, details: { kind, fileName: doc.fileName } });
  return { _id: doc._id.toHexString(), url: doc.url, fileName: doc.fileName, kind };
}, { perm: ["qc.inspect", "receive", "ship", "production.execute"] });
