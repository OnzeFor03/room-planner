import { requireIdentity } from "../../../../cursor/identity";
import { CATALOG, getItem } from "@/lib/catalog";
import { collides, footprint } from "@/lib/geometry";
import { aiKey, proposeLayout } from "@/lib/grok";
import { planLayout } from "@/lib/planner";
import { allowAi } from "@/lib/rate-limit";
import type { PlacedItem, RoomAnalysis, RoomType, StyleId } from "@/lib/types";
import { roomSize } from "@/lib/types";

export const dynamic = "force-dynamic";

const ROOMS: RoomType[] = ["living", "bedroom", "kitchen", "kids", "office"];
const STYLES: StyleId[] = ["modern", "scandi", "minimal", "japandi", "classic", "loft"];

function validPlacements(
  raw: unknown,
  widthM: number,
  lengthM: number,
): PlacedItem[] | null {
  if (!raw || typeof raw !== "object") return null;
  const list = (raw as { items?: unknown }).items;
  if (!Array.isArray(list) || list.length < 1 || list.length > 16) return null;
  const placed: PlacedItem[] = [];
  const boxes = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") return null;
    const row = entry as Record<string, unknown>;
    const item = typeof row.catalogId === "string" ? getItem(row.catalogId) : undefined;
    if (!item) return null;
    const next: PlacedItem = {
      instanceId: Math.random().toString(36).slice(2, 10),
      catalogId: item.id,
      x: Number(row.x),
      z: Number(row.z),
      rotation: ((Number(row.rotationDeg) || 0) * Math.PI) / 180,
    };
    if (![next.x, next.z, next.rotation].every(Number.isFinite)) return null;
    const box = footprint(item, next);
    const others = boxes.filter((_, index) => getItem(placed[index].catalogId)?.category !== "rug");
    if (item.category !== "rug" && collides(box, others, widthM, lengthM)) return null;
    placed.push(next);
    boxes.push(box);
  }
  return placed;
}

export async function POST(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  if (!(await allowAi(`layout:${identity.sub}`, 30, "layout:global", 60, 60 * 60 * 1000))) {
    return Response.json({ error: "Хэт олон хүсэлт илгээлээ. Түр хүлээнэ үү." }, { status: 429 });
  }
  const body = (await request.json().catch(() => null)) as {
    areaM2?: unknown;
    roomType?: unknown;
    style?: unknown;
    analysis?: RoomAnalysis;
  } | null;
  const areaM2 = Number(body?.areaM2);
  const roomType = body?.roomType as RoomType;
  const style = body?.style as StyleId;
  const analysis = body?.analysis;
  if (!Number.isFinite(areaM2) || areaM2 < 4 || areaM2 > 80 || !ROOMS.includes(roomType) || !STYLES.includes(style) || !analysis) {
    return Response.json({ error: "Төлөвлөгөөний өгөгдөл дутуу байна." }, { status: 400 });
  }
  const fallback = planLayout({ areaM2, analysis, roomType, style });
  if (!aiKey()) {
    return Response.json(
      { source: "rules", items: fallback, aiAvailable: false },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }
  const { widthM, lengthM } = roomSize(areaM2, analysis.aspectRatio);
  const shortlist = CATALOG.filter((item) => item.styles.includes(style) || item.category === "rug" || item.category === "lamp" || item.category === "plant")
    .slice(0, 40)
    .map((item) => ({
      id: item.id,
      category: item.category,
      w: item.widthCm,
      d: item.depthCm,
      price: item.priceMnt,
    }));
  try {
    const raw = await proposeLayout(
      `Plan furniture for a Mongolian apartment room. Room width ${widthM.toFixed(2)} m along X, length ${lengthM.toFixed(2)} m along Z, origin at center. Room type: ${roomType}. Style: ${style}. Openings: ${JSON.stringify(analysis.openings)}. Keep 70 cm walkways and do not block doors or windows. Use only these catalog ids: ${JSON.stringify(shortlist)}. Return only JSON: {"items":[{"catalogId":"...","x":0,"z":0,"rotationDeg":0}]}. x and z are meters.`,
    );
    const items = validPlacements(raw, widthM, lengthM);
    return Response.json(
      { source: items ? "ai" : "rules", items: items ?? fallback, aiAvailable: true },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return Response.json(
      { source: "rules", items: fallback, aiAvailable: true },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
