import { requireIdentity } from "../../../../../cursor/identity";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

type ApartmentRow = {
  id: string;
  title: string;
  state: unknown;
  updated_at: string;
};

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return Response.json({ error: "Олдсонгүй." }, { status: 404 });
  }
  const rows = await sql<ApartmentRow>("select id, title, state, updated_at from apartments where id = $1 and stage = $2", [id, identity.stage]);
  const row = rows[0];
  if (!row) return Response.json({ error: "Олдсонгүй." }, { status: 404 });
  return Response.json(
    { id: row.id, title: row.title, updatedAt: row.updated_at, state: row.state },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return Response.json({ error: "Олдсонгүй." }, { status: 404 });
  }
  const removed = await sql<{ id: string }>("delete from apartments where id = $1 and stage = $2 returning id", [id, identity.stage]);
  if (!removed[0]) {
    return Response.json({ error: "Олдсонгүй." }, { status: 404 });
  }
  return new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
}
