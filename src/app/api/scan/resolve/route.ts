import { route } from "@/lib/api";
import { resolveScan } from "@/domain/scan";

export const GET = route(async ({ ctx }, req) => resolveScan(ctx, new URL(req.url).searchParams.get("code") ?? ""));
