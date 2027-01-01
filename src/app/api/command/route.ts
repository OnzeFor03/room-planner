import { requireIdentity } from "../../../../cursor/identity";
import { aiKey, interpretCommand } from "@/lib/grok";
import { allowAi } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  if (!(await allowAi(`layout:${identity.sub}`, 30, "layout:global", 60, 60 * 60 * 1000))) {
    return Response.json({ error: "Хэт олон хүсэлт илгээлээ. Түр хүлээнэ үү." }, { status: 429 });
  }
  const body = (await request.json().catch(() => null)) as { text?: unknown; context?: unknown } | null;
  const text = typeof body?.text === "string" ? body.text.trim().slice(0, 400) : "";
  if (!text) return Response.json({ error: "Команд хоосон байна." }, { status: 400 });
  if (!aiKey()) {
    return Response.json({ available: false, command: null }, { headers: { "Cache-Control": "private, no-store" } });
  }
  const context = typeof body?.context === "string" ? body.context.slice(0, 2500) : "";
  try {
    const command = await interpretCommand(
      `You control a Mongolian apartment furniture planner. Read the user's command and the apartment context. Return only JSON with keys: action (place|furnish|loosen|unknown), category (sofa|bed|wardrobe|table|chair|desk|shelf|tv|rug|lamp|plant|decor|null), near (window|door|null), roomType (living|bedroom|kitchen|kids|office|bath|corridor|balcony|null), budgetMnt (number|null). Command: ${text}. Context: ${context}`,
    );
    return Response.json({ available: true, command }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json(
      { available: true, command: null, error: "Командыг боловсруулж чадсангүй." },
      { status: 502, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
