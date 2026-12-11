import { getDb } from "@/db/client";
import { col } from "@/db/collections";
import { signUp, type SignUpInput } from "@/domain/users";
import { body, errorResponse, fail, json, sameOrigin } from "@/lib/api";
import { clientAddress } from "@/lib/auth/sessions";

export const dynamic = "force-dynamic";

/** The sites someone can choose when asking for an account (code and name only). */
export async function GET() {
  try {
    const sites = await col(await getDb())
      .sites.find({ active: true }, { projection: { code: 1, name: 1 } })
      .sort({ code: 1 })
      .toArray();
    return json({ sites: sites.map((s) => ({ id: s._id.toHexString(), label: `${s.code} ${s.name}` })) });
  } catch (err) {
    return errorResponse(err);
  }
}

/** Ask for an account. It stays locked until an administrator approves it. */
export async function POST(req: Request) {
  try {
    if (!sameOrigin(req)) return fail(403, "Request refused");
    await signUp(await getDb(), await body<SignUpInput>(req), await clientAddress());
    return json({ ok: true }, 201);
  } catch (err) {
    return errorResponse(err);
  }
}
