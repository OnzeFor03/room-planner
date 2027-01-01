import { requireIdentity } from "../../../../cursor/identity";
import { aiKey, analyzeRoomPhoto, normalizeAnalysis } from "@/lib/grok";
import { dataUrlOf, parseDataUrl } from "@/lib/images";
import { defaultAnalysis } from "@/lib/planner";
import { allowAi } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  if (!(await allowAi(`analyze:${identity.sub}`, 20, "analyze:global", 40, 60 * 60 * 1000))) {
    return Response.json({ error: "Хэт олон хүсэлт илгээлээ. Түр хүлээнэ үү." }, { status: 429 });
  }
  const body = (await request.json().catch(() => null)) as { image?: unknown; areaM2?: unknown } | null;
  const image = parseDataUrl(body?.image);
  const areaM2 = Number(body?.areaM2);
  if (!image || !Number.isFinite(areaM2) || areaM2 < 4 || areaM2 > 80) {
    return Response.json({ error: "Зураг эсвэл талбайн утга буруу байна." }, { status: 400 });
  }
  if (!aiKey()) {
    return Response.json(
      { available: false, analysis: null },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }
  try {
    const raw = await analyzeRoomPhoto(dataUrlOf(image), areaM2);
    const analysis = normalizeAnalysis(raw, defaultAnalysis());
    return Response.json(
      { available: true, analysis },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return Response.json(
      { available: true, analysis: null, error: "Зургийг шинжилж чадсангүй. Хэмжээсийг гараар тохируулна уу." },
      { status: 502, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
