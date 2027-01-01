import type { Opening, RoomAnalysis, WallId } from "@/lib/types";

const WALLS: WallId[] = ["north", "south", "east", "west"];

export function aiKey() {
  return process.env.XAI_API_KEY?.trim() ?? "";
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

function hex(value: unknown, fallback: string) {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

function wall(value: unknown, fallback: WallId): WallId {
  return WALLS.includes(value as WallId) ? (value as WallId) : fallback;
}

export function normalizeAnalysis(raw: unknown, fallback: RoomAnalysis): RoomAnalysis {
  const data = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const openingsIn = Array.isArray(data.openings) ? data.openings : [];
  const openings: Opening[] = openingsIn.slice(0, 8).flatMap((entry, index) => {
    if (!entry || typeof entry !== "object") return [];
    const row = entry as Record<string, unknown>;
    const kind = row.kind === "door" || row.kind === "radiator" || row.kind === "window" ? row.kind : null;
    if (!kind) return [];
    return [
      {
        id: `${kind}-${index}`,
        kind,
        wall: wall(row.wall, "north"),
        offset: clamp(Number(row.offset) || 0.5, 0.08, 0.92),
        widthM: clamp(Number(row.widthM) || (kind === "door" ? 0.9 : 1.2), 0.4, 3.2),
        heightM: clamp(Number(row.heightM) || (kind === "door" ? 2.05 : 1.3), 0.4, 2.4),
        sillM: clamp(Number(row.sillM) || (kind === "window" ? 0.9 : 0), 0, 1.4),
      },
    ];
  });
  return {
    aspectRatio: clamp(Number(data.aspectRatio) || fallback.aspectRatio, 0.55, 2.2),
    ceilingM: clamp(Number(data.ceilingM) || fallback.ceilingM, 2.3, 3.4),
    wallColor: hex(data.wallColor, fallback.wallColor),
    floorColor: hex(data.floorColor, fallback.floorColor),
    wallMaterial: typeof data.wallMaterial === "string" ? data.wallMaterial.slice(0, 40) : fallback.wallMaterial,
    floorMaterial: typeof data.floorMaterial === "string" ? data.floorMaterial.slice(0, 40) : fallback.floorMaterial,
    lightFrom: wall(data.lightFrom, fallback.lightFrom),
    currentStyle: typeof data.currentStyle === "string" ? data.currentStyle.slice(0, 40) : fallback.currentStyle,
    openings: openings.length ? openings : fallback.openings,
    source: "ai",
  };
}

function extractJson(text: string) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1)) as unknown;
  } catch {
    return null;
  }
}

function responseText(payload: unknown) {
  if (!payload || typeof payload !== "object") return "";
  const data = payload as { output_text?: string; output?: { content?: { text?: string; type?: string }[] }[] };
  if (typeof data.output_text === "string") return data.output_text;
  const chunks: string[] = [];
  for (const item of data.output ?? []) {
    for (const part of item.content ?? []) {
      if (typeof part.text === "string") chunks.push(part.text);
    }
  }
  return chunks.join("\n");
}

export async function analyzeRoomPhoto(imageDataUrl: string, areaM2: number, key = aiKey()) {
  const response = await fetch("https://api.grok.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "grok-4.7",
      input: [
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: `Analyze this apartment room photo. Floor area is ${areaM2} m². Return only JSON with keys: aspectRatio (length divided by width, number), ceilingM (number, default 2.7 if unsure), wallColor (#rrggbb), floorColor (#rrggbb), wallMaterial (short English or Mongolian), floorMaterial, lightFrom (north|south|east|west, where north is the far wall in the photo), currentStyle (short), openings (array of {kind: window|door|radiator, wall, offset 0-1 along that wall, widthM, heightM, sillM}). Do not invent exact measurements beyond visual estimates.`,
            },
            { type: "input_image", image_url: imageDataUrl },
          ],
        },
      ],
    }),
  });
  if (!response.ok) {
    throw new Error(`analyze failed ${response.status}`);
  }
  const payload = await response.json();
  return extractJson(responseText(payload));
}

export async function proposeLayout(prompt: string, key = aiKey()) {
  const response = await fetch("https://api.grok.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "grok-4.7",
      input: [{ role: "user", content: [{ type: "input_text", text: prompt }] }],
    }),
  });
  if (!response.ok) throw new Error(`layout failed ${response.status}`);
  const payload = await response.json();
  return extractJson(responseText(payload));
}

export async function interpretCommand(prompt: string, key = aiKey()) {
  const response = await fetch("https://api.grok.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "grok-4.7",
      input: [{ role: "user", content: [{ type: "input_text", text: prompt }] }],
    }),
  });
  if (!response.ok) throw new Error(`command failed ${response.status}`);
  const payload = await response.json();
  return extractJson(responseText(payload));
}

export async function redesignPhoto(imageDataUrl: string, prompt: string, key = aiKey()) {
  const response = await fetch("https://api.grok.com/v1/images/edits", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "grok-imagine-image-2.0",
      prompt,
      image: { url: imageDataUrl, type: "image_url" },
      response_format: "b64_json",
    }),
  });
  if (!response.ok) throw new Error(`redesign failed ${response.status}`);
  const payload = (await response.json()) as {
    data?: { b64_json?: string | null; url?: string | null; mime_type?: string }[];
  };
  const first = payload.data?.[0];
  if (first?.b64_json) {
    const mime = first.mime_type === "image/png" ? "image/png" : "image/jpeg";
    return `data:${mime};base64,${first.b64_json}`;
  }
  if (first?.url && first.url.startsWith("https://imgen.x.ai/")) {
    if (typeof window !== "undefined") throw new Error("redesign image host blocked");
    const image = await fetch(first.url);
    if (!image.ok) throw new Error("redesign image missing");
    const bytes = new Uint8Array(await image.arrayBuffer());
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    const mime = image.headers.get("content-type")?.includes("png") ? "image/png" : "image/jpeg";
    return `data:${mime};base64,${btoa(binary)}`;
  }
  throw new Error("redesign empty");
}
