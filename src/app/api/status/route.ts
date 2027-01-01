import { requireIdentity } from "../../../../cursor/identity";
import { aiKey } from "@/lib/grok";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  return Response.json(
    { aiAvailable: aiKey() !== "" },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
