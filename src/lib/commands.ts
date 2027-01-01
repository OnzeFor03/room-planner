import type { AptRoom } from "@/lib/apartment";
import type { AptRoomType, Category } from "@/lib/types";
import { APT_ROOM_LABEL } from "@/lib/types";

export type PlannerCommand =
  | { action: "place"; category: Category; near: "window" | "door" | null; roomType: AptRoomType | null }
  | { action: "furnish"; roomType: AptRoomType | null; budgetMnt: number | null }
  | { action: "loosen"; roomType: AptRoomType | null }
  | { action: "unknown"; text: string };

const CATEGORY_WORDS: { category: Category; words: string[] }[] = [
  { category: "sofa", words: ["буйдан", "буйданг"] },
  { category: "bed", words: ["ор", "орыг", "орны"] },
  { category: "table", words: ["ширээ", "ширээг"] },
  { category: "chair", words: ["сандал", "сандалыг"] },
  { category: "wardrobe", words: ["шкаф", "шкафыг"] },
  { category: "desk", words: ["ажлын ширээ"] },
  { category: "tv", words: ["зурагт", "телевиз"] },
  { category: "lamp", words: ["гэрэл", "чийдэн"] },
  { category: "plant", words: ["ургамал"] },
  { category: "rug", words: ["хивс"] },
  { category: "shelf", words: ["тавиур"] },
];

function roomTypeFromText(text: string): AptRoomType | null {
  const pairs: [AptRoomType, string[]][] = [
    ["living", ["зочны"]],
    ["bedroom", ["унтлаг"]],
    ["kitchen", ["гал тогоо", "галтогоо"]],
    ["kids", ["хүүхд"]],
    ["office", ["ажлын өрөө", "ажлын"]],
    ["bath", ["ариун"]],
    ["corridor", ["коридор"]],
    ["balcony", ["тагт"]],
  ];
  for (const [type, words] of pairs) {
    if (words.some((word) => text.includes(word))) return type;
  }
  return null;
}

function budgetFromText(text: string) {
  const match = text.replace(/\s/g, "").match(/(\d[\d,]*)\s*₮?/);
  if (!match) return null;
  const value = Number(match[1].replace(/,/g, ""));
  return Number.isFinite(value) && value >= 1000 ? value : null;
}

export function parseCommand(raw: string): PlannerCommand {
  const text = raw.trim().toLowerCase();
  if (!text) return { action: "unknown", text: raw };
  const roomType = roomTypeFromText(text);
  if (text.includes("чөлөө") || text.includes("зайтай") || text.includes("сул")) {
    return { action: "loosen", roomType };
  }
  if (text.includes("тохиж") || text.includes("тавилгаж") || text.includes("байрлуулж өг")) {
    return { action: "furnish", roomType, budgetMnt: budgetFromText(text) };
  }
  const category = CATEGORY_WORDS.find((entry) => entry.words.some((word) => text.includes(word)))?.category ?? null;
  if (category && (text.includes("тавь") || text.includes("байрлуул") || text.includes("зөө"))) {
    const near = text.includes("цонх") ? "window" : text.includes("хаалга") ? "door" : null;
    return { action: "place", category, near, roomType };
  }
  return { action: "unknown", text: raw };
}

export function findRoom(rooms: AptRoom[], roomType: AptRoomType | null, selectedId: string | null) {
  if (roomType) return rooms.find((room) => room.type === roomType) ?? null;
  return rooms.find((room) => room.id === selectedId) ?? rooms[0] ?? null;
}

export function commandLabel(command: PlannerCommand) {
  if (command.action === "furnish") {
    const room = command.roomType ? APT_ROOM_LABEL[command.roomType] : "байр";
    return command.budgetMnt ? `${room}-г ${command.budgetMnt.toLocaleString("mn-MN")} ₮-өөр тохижууллаа.` : `${room}-г тохижууллаа.`;
  }
  if (command.action === "loosen") return "Илүү чөлөөтэй болголоо.";
  if (command.action === "place") return "Тавилгыг заасан газарт байрлууллаа.";
  return "Энэ командыг ойлгосонгүй. Жишээ нь: буйданг цонхны дэргэд тавь.";
}
