import { body, route } from "@/lib/api";
import { receive, type ReceiveInput } from "@/domain/receiving";

export const POST = route(async ({ ctx }, req) => {
  const r = await receive(ctx, await body<ReceiveInput>(req));
  return { receipt: { _id: r.receipt._id.toHexString(), code: r.receipt.code }, lpnCodes: r.lpnCodes, lotCodes: r.lotCodes, warnings: r.warnings };
}, { perm: "receive" });
