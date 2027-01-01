import { STATIC_EXPORT } from "@/lib/asset";
import { CATALOG, getItem } from "@/lib/catalog";
import { collides, footprint } from "@/lib/geometry";
import { analyzeRoomPhoto, interpretCommand, normalizeAnalysis, proposeLayout, redesignPhoto } from "@/lib/grok";
import { parseCommand, type PlannerCommand } from "@/lib/commands";
import type { AptRoomType, Category } from "@/lib/types";
import {
  deleteApartment as deleteLocalApartment,
  deleteDesign as deleteLocalDesign,
  getApartment as getLocalApartment,
  getDesign as getLocalDesign,
  listApartments as listLocalApartments,
  listDesigns as listLocalDesigns,
  readBrowserKey,
  saveApartment as saveLocalApartment,
  saveDesign as saveLocalDesign,
} from "@/lib/local-store";
import { defaultAnalysis, planLayout } from "@/lib/planner";
import type { ApartmentState } from "@/lib/apartment";
import type { DesignState, PlacedItem, RoomAnalysis, RoomType, StyleId } from "@/lib/types";
import { roomSize } from "@/lib/types";

const STYLE_TEXT: Record<StyleId, string> = {
  modern: "modern interior with clean lines and calm neutral colors",
  scandi: "Scandinavian interior with light wood and soft daylight",
  minimal: "minimal interior with few objects and open floor",
  japandi: "Japandi interior with low furniture and natural materials",
  classic: "classic warm interior with balanced furniture",
  loft: "loft interior with deeper colors and simple forms",
};

async function readJson<T>(response: Response) {
  return (await response.json().catch(() => null)) as T | null;
}

export async function aiAvailable() {
  if (STATIC_EXPORT) return Boolean(readBrowserKey());
  const response = await fetch("/api/status");
  if (!response.ok) return false;
  const data = await readJson<{ aiAvailable?: boolean }>(response);
  return Boolean(data?.aiAvailable);
}

export async function analyzePhoto(image: string, areaM2: number) {
  if (!STATIC_EXPORT) {
    const response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image, areaM2 }),
    });
    const data = await readJson<{ analysis?: RoomAnalysis | null; error?: string }>(response);
    return { analysis: data?.analysis ?? null, error: data?.error };
  }
  const key = readBrowserKey();
  if (!key) return { analysis: null };
  try {
    const raw = await analyzeRoomPhoto(image, areaM2, key);
    return { analysis: normalizeAnalysis(raw, defaultAnalysis()) };
  } catch {
    return { analysis: null, error: "Зургийг шинжилж чадсангүй. Хэмжээсийг гараар тохируулна уу." };
  }
}

function validPlacements(raw: unknown, widthM: number, lengthM: number): PlacedItem[] | null {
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

export async function proposeRoomLayout(input: {
  areaM2: number;
  roomType: RoomType;
  style: StyleId;
  analysis: RoomAnalysis;
}) {
  if (!STATIC_EXPORT) {
    const response = await fetch("/api/layout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const data = await readJson<{ items?: PlacedItem[]; source?: string }>(response);
    return {
      items: data?.items?.length ? data.items : planLayout(input),
      source: data?.source ?? "rules",
    };
  }
  const fallback = planLayout(input);
  const key = readBrowserKey();
  if (!key) return { items: fallback, source: "rules" };
  const { widthM, lengthM } = roomSize(input.areaM2, input.analysis.aspectRatio);
  const shortlist = CATALOG.filter((item) => item.styles.includes(input.style) || item.category === "rug" || item.category === "lamp" || item.category === "plant")
    .slice(0, 40)
    .map((item) => ({ id: item.id, category: item.category, w: item.widthCm, d: item.depthCm, price: item.priceMnt }));
  try {
    const raw = await proposeLayout(
      `Plan furniture for a Mongolian apartment room. Room width ${widthM.toFixed(2)} m along X, length ${lengthM.toFixed(2)} m along Z, origin at center. Room type: ${input.roomType}. Style: ${input.style}. Openings: ${JSON.stringify(input.analysis.openings)}. Keep 70 cm walkways and do not block doors or windows. Use only these catalog ids: ${JSON.stringify(shortlist)}. Return only JSON: {"items":[{"catalogId":"...","x":0,"z":0,"rotationDeg":0}]}. x and z are meters.`,
      key,
    );
    const items = validPlacements(raw, widthM, lengthM);
    return { items: items ?? fallback, source: items ? "ai" : "rules" };
  } catch {
    return { items: fallback, source: "rules" };
  }
}

export async function redesignRoom(image: string, style: StyleId, catalogIds: string[]) {
  if (!STATIC_EXPORT) {
    const response = await fetch("/api/redesign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image, style, catalogIds }),
    });
    const data = await readJson<{ image?: string; error?: string }>(response);
    return { image: data?.image, error: data?.error };
  }
  const key = readBrowserKey();
  if (!key) return { error: "AI-аар шинэчилсэн бодит зураг түлхүүр хүлээж байна. Түлхүүр нэмэгдсэний дараа энэ хэсэг ажиллана." };
  const names = catalogIds.map((id) => getItem(id)?.name).filter(Boolean).slice(0, 12);
  const prompt = `Edit this real apartment room photo. Keep the same camera angle, windows, doors, walls, and floor. Redesign the interior as a ${STYLE_TEXT[style]}. Place these real furniture pieces naturally, with realistic scale and lighting: ${names.join("; ") || "a calm furniture arrangement"}. Photorealistic, no text, no watermark.`;
  try {
    return { image: await redesignPhoto(image, prompt, key) };
  } catch {
    return { error: "Бодит зургийг үүсгэж чадсангүй. Дахин оролдоно уу." };
  }
}

export async function listSavedDesigns() {
  if (STATIC_EXPORT) {
    const designs = await listLocalDesigns();
    return designs.map((row) => ({
      id: row.id,
      title: row.title,
      roomType: row.roomType,
      updatedAt: row.updatedAt,
      savedBy: row.savedBy,
      editedBy: row.editedBy,
      thumb: row.thumb,
    }));
  }
  const response = await fetch("/api/designs");
  if (!response.ok) return [];
  const data = await readJson<{ designs: Array<{ id: string; title: string; roomType: string; updatedAt: string; savedBy: string; editedBy: string; thumb: string }> }>(response);
  return data?.designs ?? [];
}

export async function saveRoomDesign(input: { id: string | null; title: string; photo: string; thumb: string; state: DesignState }) {
  if (STATIC_EXPORT) {
    try {
      return { id: await saveLocalDesign({ ...input, id: input.id ?? undefined }) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Хадгалж чадсангүй." };
    }
  }
  const response = await fetch("/api/designs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = await readJson<{ id?: string; error?: string }>(response);
  if (!response.ok || !data?.id) return { error: data?.error || "Хадгалж чадсангүй." };
  return { id: data.id };
}

export async function openRoomDesign(id: string) {
  if (STATIC_EXPORT) {
    const row = await getLocalDesign(id);
    if (!row) return null;
    return { id: row.id, title: row.title, photo: row.photo, state: row.state as DesignState };
  }
  const response = await fetch(`/api/designs/${id}`);
  if (!response.ok) return null;
  return readJson<{ id: string; title: string; photo: string; state: DesignState }>(response);
}

export async function removeRoomDesign(id: string) {
  if (STATIC_EXPORT) {
    const removed = await deleteLocalDesign(id);
    return removed ? null : "Устгаж чадсангүй.";
  }
  const response = await fetch(`/api/designs/${id}`, { method: "DELETE" });
  if (response.ok) return null;
  const data = await readJson<{ error?: string }>(response);
  return data?.error || "Устгаж чадсангүй.";
}

export async function listSavedApartments() {
  if (STATIC_EXPORT) {
    const apartments = await listLocalApartments();
    return apartments.map((row) => ({
      id: row.id,
      title: row.title,
      updatedAt: row.updatedAt,
      savedBy: row.savedBy,
      editedBy: row.editedBy,
      thumb: row.thumb,
    }));
  }
  const response = await fetch("/api/apartments");
  if (!response.ok) return [];
  const data = await readJson<{ apartments: Array<{ id: string; title: string; updatedAt: string; savedBy: string; editedBy: string; thumb: string }> }>(response);
  return data?.apartments ?? [];
}

export async function saveApartmentPlan(input: { id: string | null; title: string; thumb: string; state: ApartmentState }) {
  if (STATIC_EXPORT) {
    try {
      return { id: await saveLocalApartment({ ...input, id: input.id ?? undefined }) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Хадгалж чадсангүй." };
    }
  }
  const response = await fetch("/api/apartments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = await readJson<{ id?: string; error?: string }>(response);
  if (!response.ok || !data?.id) return { error: data?.error || "Хадгалж чадсангүй." };
  return { id: data.id };
}

export async function openApartmentPlan(id: string) {
  if (STATIC_EXPORT) {
    const row = await getLocalApartment(id);
    if (!row) return null;
    return { id: row.id, title: row.title, state: row.state as ApartmentState };
  }
  const response = await fetch(`/api/apartments/${id}`);
  if (!response.ok) return null;
  return readJson<{ id: string; title: string; state: ApartmentState }>(response);
}

const COMMAND_ACTIONS = new Set(["place", "furnish", "loosen", "unknown"]);
const COMMAND_CATEGORIES = new Set(["sofa", "bed", "wardrobe", "table", "chair", "desk", "shelf", "tv", "rug", "lamp", "plant", "decor"]);
const COMMAND_ROOMS = new Set(["living", "bedroom", "kitchen", "kids", "office", "bath", "corridor", "balcony"]);

function normalizeCommand(raw: unknown, fallbackText: string): PlannerCommand {
  if (!raw || typeof raw !== "object") return parseCommand(fallbackText);
  const row = raw as Record<string, unknown>;
  const action = typeof row.action === "string" && COMMAND_ACTIONS.has(row.action) ? row.action : "unknown";
  const roomType = typeof row.roomType === "string" && COMMAND_ROOMS.has(row.roomType) ? (row.roomType as AptRoomType) : null;
  if (action === "furnish") {
    const budget = Number(row.budgetMnt);
    return { action, roomType, budgetMnt: Number.isFinite(budget) && budget >= 1000 ? budget : null };
  }
  if (action === "loosen") return { action, roomType };
  if (action === "place") {
    const category = typeof row.category === "string" && COMMAND_CATEGORIES.has(row.category) ? (row.category as Category) : null;
    if (!category) return parseCommand(fallbackText);
    const near = row.near === "window" || row.near === "door" ? row.near : null;
    return { action, category, near, roomType };
  }
  return parseCommand(fallbackText);
}

export async function interpretPlannerCommand(text: string, context: string) {
  const fallback = parseCommand(text);
  if (!STATIC_EXPORT) {
    const response = await fetch("/api/command", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, context }),
    });
    const data = await readJson<{ command?: unknown }>(response);
    if (!response.ok || !data?.command) return fallback;
    return normalizeCommand(data.command, text);
  }
  const key = readBrowserKey();
  if (!key) return fallback;
  try {
    const raw = await interpretCommand(
      `You control a Mongolian apartment furniture planner. Read the user's command and the apartment context. Return only JSON with keys: action (place|furnish|loosen|unknown), category (sofa|bed|wardrobe|table|chair|desk|shelf|tv|rug|lamp|plant|decor|null), near (window|door|null), roomType (living|bedroom|kitchen|kids|office|bath|corridor|balcony|null), budgetMnt (number|null). Command: ${text}. Context: ${context}`,
      key,
    );
    return normalizeCommand(raw, text);
  } catch {
    return fallback;
  }
}

export async function removeApartmentPlan(id: string) {
  if (STATIC_EXPORT) {
    const removed = await deleteLocalApartment(id);
    return removed ? null : "Устгаж чадсангүй.";
  }
  const response = await fetch(`/api/apartments/${id}`, { method: "DELETE" });
  if (response.ok) return null;
  const data = await readJson<{ error?: string }>(response);
  return data?.error || "Устгаж чадсангүй.";
}
