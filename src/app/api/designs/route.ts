import { requireIdentity } from "../../../../cursor/identity";
import { sql } from "@/lib/db";
import { parseDataUrl } from "@/lib/images";
import type { DesignState } from "@/lib/types";

export const dynamic = "force-dynamic";

type DesignRow = {
  id: string;
  title: string;
  room_type: string;
  thumb: Buffer;
  updated_at: string;
  created_by_name: string;
  updated_by_name: string;
};

export async function GET(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const rows = await sql<DesignRow>(
    "select id, title, room_type, thumb, updated_at, created_by_name, updated_by_name from designs where stage = $1 order by updated_at desc limit 80",
    [identity.stage],
  );
  return Response.json(
    {
      designs: rows.map((row) => ({
        id: row.id,
        title: row.title,
        roomType: row.room_type,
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
    photo?: unknown;
    thumb?: unknown;
    state?: DesignState;
  } | null;
  const title = typeof body?.title === "string" ? body.title.trim().slice(0, 80) : "";
  const photo = parseDataUrl(body?.photo);
  const thumb = parseDataUrl(body?.thumb);
  const state = body?.state;
  if (!title || !photo || !thumb || !state || typeof state !== "object") {
    return Response.json({ error: "Хадгалах мэдээлэл дутуу байна." }, { status: 400 });
  }
  const encoded = JSON.stringify(state);
  if (encoded.length > 180_000) {
    return Response.json({ error: "Төлөвлөгөө хэт том байна." }, { status: 400 });
  }
  const existingId = typeof body?.id === "string" && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : "";
  const name = identity.kind === "person" ? identity.name.slice(0, 80) : "";
  if (existingId) {
    const existing = await sql<{ id: string }>("select id from designs where id = $1 and stage = $2", [existingId, identity.stage]);
    if (existing[0]) {
      await sql(
        `update designs set
           title = $2,
           room_type = $3,
           photo = $4,
           photo_mime = $5,
           thumb = $6,
           state = $7::jsonb,
           updated_by_name = $8,
           updated_at = now()
         where id = $1 and stage = $9`,
        [existingId, title, state.roomType ?? "living", photo.bytes, photo.mime, thumb.bytes, encoded, name, identity.stage],
      );
      return Response.json({ id: existingId }, { headers: { "Cache-Control": "private, no-store" } });
    }
  }
  const count = await sql<{ n: string }>("select count(*)::text as n from designs where created_by = $1 and stage = $2", [identity.sub, identity.stage]);
  if (Number(count[0]?.n ?? 0) >= 40) {
    return Response.json({ error: "Хадгалсан өрөөний тоо дээд хэмжээнд хүрсэн байна." }, { status: 400 });
  }
  const total = await sql<{ n: string }>("select count(*)::text as n from designs where stage = $1", [identity.stage]);
  if (Number(total[0]?.n ?? 0) >= 200) {
    return Response.json({ error: "Хадгалсан өрөөний тоо дээд хэмжээнд хүрсэн байна." }, { status: 400 });
  }
  const id = crypto.randomUUID();
  await sql(
    `insert into designs (id, title, room_type, photo, photo_mime, thumb, state, created_by, created_by_name, updated_by_name, stage)
     values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $9, $10)`,
    [id, title, state.roomType ?? "living", photo.bytes, photo.mime, thumb.bytes, encoded, identity.sub, name, identity.stage],
  );
  return Response.json({ id }, { headers: { "Cache-Control": "private, no-store" } });
}
