import { requireIdentity } from "../../../../cursor/identity";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const name = identity.kind === "person" ? identity.name : "";
  return Response.json(
    { name },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
