import { requireIdentity } from "../../../../cursor/identity";
import { sql } from "@/lib/db";
import { parseDataUrl } from "@/lib/images";
import type { ApartmentState } from "@/lib/apartment";

export const dynamic = "force-dynamic";

type ApartmentRow = {
  id: string;
  title: string;
  thumb: Buffer;
  updated_at: string;
  created_by_name: string;
  updated_by_name: string;
};

function validState(state: unknown): state is ApartmentState {
  if (!state || typeof state !== "object") return false;
  const value = state as ApartmentState;
  if (typeof value.title !== "string" || !Array.isArray(value.rooms)) return false;
  if (value.rooms.length < 1 || value.rooms.length > 10) return false;
  return value.rooms.every((room) => room && typeof room.id === "string" && typeof room.type === "string" && Number.isFinite(room.areaM2));
}

export async function GET(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const rows = await sql<ApartmentRow>(
    "select id, title, thumb, updated_at, created_by_name, updated_by_name from apartments where stage = $1 order by updated_at desc limit 60",
    [identity.stage],
  );
  return Response.json(
    {
      apartments: rows.map((row) => ({
        id: row.id,
        title: row.title,
        updatedAt: row.updated_at,
        savedBy: row.created_by_name,
        editedBy: row.updated_by_name || row.created_by_name,
        thumb: `data:image/jpeg;base64,${Buffer.from(row.thumb).toString("base64")}`,
      })),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json().catch(() => null)) as {
    id?: unknown;
    title?: unknown;
    thumb?: unknown;
    state?: unknown;
  } | null;
  const title = typeof body?.title === "string" ? body.title.trim().slice(0, 80) : "";
  const thumb = parseDataUrl(body?.thumb);
  if (!title || !thumb || !validState(body?.state)) {
    return Response.json({ error: "Хадгалах мэдээлэл дутуу байна." }, { status: 400 });
  }
  const encoded = JSON.stringify(body.state);
  if (encoded.length > 6_000_000) {
    return Response.json({ error: "Төлөвлөгөө хэт том байна." }, { status: 400 });
  }
  const existingId = typeof body?.id === "string" && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : "";
  const name = identity.kind === "person" ? identity.name.slice(0, 80) : "";
  if (existingId) {
    const existing = await sql<{ id: string }>("select id from apartments where id = $1 and stage = $2", [existingId, identity.stage]);
    if (existing[0]) {
      await sql(
        `update apartments set
           title = $2,
           thumb = $3,
           state = $4::jsonb,
           updated_by_name = $5,
           updated_at = now()
         where id = $1 and stage = $6`,
        [existingId, title, thumb.bytes, encoded, name, identity.stage],
      );
      return Response.json({ id: existingId }, { headers: { "Cache-Control": "private, no-store" } });
    }
  }
  const count = await sql<{ n: string }>("select count(*)::text as n from apartments where created_by = $1 and stage = $2", [identity.sub, identity.stage]);
  if (Number(count[0]?.n ?? 0) >= 30) {
    return Response.json({ error: "Хадгалсан байрны тоо дээд хэмжээнд хүрсэн байна." }, { status: 400 });
  }
  const total = await sql<{ n: string }>("select count(*)::text as n from apartments where stage = $1", [identity.stage]);
  if (Number(total[0]?.n ?? 0) >= 100) {
    return Response.json({ error: "Хадгалсан байрны тоо дээд хэмжээнд хүрсэн байна." }, { status: 400 });
  }
  const id = crypto.randomUUID();
  await sql(
    `insert into apartments (id, title, thumb, state, created_by, created_by_name, updated_by_name, stage)
     values ($1, $2, $3, $4::jsonb, $5, $6, $6, $7)`,
    [id, title, thumb.bytes, encoded, identity.sub, name, identity.stage],
  );
  return Response.json({ id }, { headers: { "Cache-Control": "private, no-store" } });
}
