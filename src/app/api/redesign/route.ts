import { requireIdentity } from "../../../../cursor/identity";
import { getItem } from "@/lib/catalog";
import { aiKey, redesignPhoto } from "@/lib/grok";
import { dataUrlOf, parseDataUrl } from "@/lib/images";
import { allowAi } from "@/lib/rate-limit";
import type { StyleId } from "@/lib/types";

export const dynamic = "force-dynamic";

const STYLE_TEXT: Record<StyleId, string> = {
  modern: "modern interior with clean lines and calm neutral colors",
  scandi: "Scandinavian interior with light wood and soft daylight",
  minimal: "minimal interior with few objects and open floor",
  japandi: "Japandi interior with low furniture and natural materials",
  classic: "classic warm interior with balanced furniture",
  loft: "loft interior with deeper colors and simple forms",
};

export async function POST(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  if (!aiKey()) {
    return Response.json(
      { available: false },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }
  if (!(await allowAi(`redesign:${identity.sub}`, 8, "redesign:global", 16, 60 * 60 * 1000))) {
    return Response.json({ error: "Зураг шинэчлэх хүсэлт хэт олон байна. Түр хүлээнэ үү." }, { status: 429 });
  }
  const body = (await request.json().catch(() => null)) as {
    image?: unknown;
    style?: StyleId;
    catalogIds?: unknown;
  } | null;
  const image = parseDataUrl(body?.image);
  const style = body?.style;
  if (!image || !style || !(style in STYLE_TEXT)) {
    return Response.json({ error: "Зураг эсвэл загвар буруу байна." }, { status: 400 });
  }
  const ids = Array.isArray(body?.catalogIds) ? body.catalogIds.filter((id) => typeof id === "string").slice(0, 12) : [];
  const names = ids.map((id) => getItem(id)?.name).filter(Boolean);
  const prompt = `Edit this real apartment room photo. Keep the same camera angle, windows, doors, walls, and floor. Redesign the interior as a ${STYLE_TEXT[style]}. Place these real furniture pieces naturally, with realistic scale and lighting: ${names.join("; ") || "a calm furniture arrangement"}. Photorealistic, no text, no watermark.`;
  try {
    const result = await redesignPhoto(dataUrlOf(image), prompt);
    return Response.json(
      { available: true, image: result },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return Response.json(
      { available: true, error: "Бодит зургийг үүсгэж чадсангүй. Дахин оролдоно уу." },
      { status: 502, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
