export type RoomType = "living" | "bedroom" | "kitchen" | "kids" | "office";
export type AptRoomType = RoomType | "bath" | "corridor" | "balcony";
export type StyleId = "modern" | "scandi" | "minimal" | "japandi" | "classic" | "loft";
export type WallId = "north" | "south" | "east" | "west";
export type ViewMode = "orbit" | "top" | "walk";
export type Category =
  | "sofa"
  | "bed"
  | "wardrobe"
  | "table"
  | "chair"
  | "desk"
  | "shelf"
  | "tv"
  | "rug"
  | "lamp"
  | "plant"
  | "decor";

export type CatalogItem = {
  id: string;
  name: string;
  store: string;
  storeId: string;
  url: string;
  priceMnt: number;
  widthCm: number;
  depthCm: number;
  heightCm: number | null;
  sizeSource: string;
  category: Category;
  styles: StyleId[];
  image: string;
  model: string;
  priceCollectedOn: string;
  tint: string;
};

export type Opening = {
  id: string;
  kind: "window" | "door" | "radiator" | "passage";
  wall: WallId;
  offset: number;
  widthM: number;
  heightM: number;
  sillM: number;
};

export type RoomAnalysis = {
  aspectRatio: number;
  ceilingM: number;
  wallColor: string;
  floorColor: string;
  wallMaterial: string;
  floorMaterial: string;
  lightFrom: WallId;
  currentStyle: string;
  openings: Opening[];
  source: "ai" | "local";
};

export type PlacedItem = {
  instanceId: string;
  catalogId: string;
  x: number;
  z: number;
  rotation: number;
};

export type DesignState = {
  roomType: RoomType;
  areaM2: number;
  analysis: RoomAnalysis;
  style: StyleId;
  items: PlacedItem[];
  photoName: string;
};

export const ROOM_TYPES: { id: RoomType; label: string }[] = [
  { id: "living", label: "Зочны өрөө" },
  { id: "bedroom", label: "Унтлагын өрөө" },
  { id: "kitchen", label: "Гал тогоо" },
  { id: "kids", label: "Хүүхдийн өрөө" },
  { id: "office", label: "Ажлын өрөө" },
];

export const APT_ROOM_TYPES: { id: AptRoomType; label: string }[] = [
  { id: "living", label: "Зочны" },
  { id: "bedroom", label: "Унтлагын" },
  { id: "kitchen", label: "Гал тогоо" },
  { id: "kids", label: "Хүүхдийн" },
  { id: "office", label: "Ажлын" },
  { id: "bath", label: "Ариун цэврийн" },
  { id: "corridor", label: "Коридор" },
  { id: "balcony", label: "Тагт" },
];

export const APT_ROOM_LABEL: Record<AptRoomType, string> = {
  living: "Зочны өрөө",
  bedroom: "Унтлагын өрөө",
  kitchen: "Гал тогоо",
  kids: "Хүүхдийн өрөө",
  office: "Ажлын өрөө",
  bath: "Ариун цэврийн өрөө",
  corridor: "Коридор",
  balcony: "Тагт",
};

export const STYLES: { id: StyleId; label: string; hint: string }[] = [
  { id: "modern", label: "Модерн", hint: "Цэвэр шугам, тайван өнгө" },
  { id: "scandi", label: "Скандинав", hint: "Цайвар мод, зөөлөн гэрэл" },
  { id: "minimal", label: "Минимал", hint: "Цөөн эд зүйл, чөлөөтэй зай" },
  { id: "japandi", label: "Япанди", hint: "Намхан тавилга, байгалийн өнгө" },
  { id: "classic", label: "Сонгодог", hint: "Дулаан материал, тэнцвэртэй байрлал" },
  { id: "loft", label: "Лофт", hint: "Гүн өнгө, энгийн хийц" },
];

export const CATEGORY_LABEL: Record<Category, string> = {
  sofa: "Буйдан",
  bed: "Ор",
  wardrobe: "Шкаф",
  table: "Ширээ",
  chair: "Сандал",
  desk: "Ажлын ширээ",
  shelf: "Тавиур",
  tv: "Зурагтын тавиур",
  rug: "Хивс",
  lamp: "Гэрэл",
  plant: "Ургамал",
  decor: "Чимэглэл",
};

export function roomSize(areaM2: number, aspectRatio: number) {
  const ratio = Math.min(2.2, Math.max(0.55, aspectRatio));
  const widthM = Math.sqrt(areaM2 / ratio);
  const lengthM = areaM2 / widthM;
  return { widthM, lengthM, ratio };
}

export function formatMnt(value: number) {
  return `${Math.round(value).toLocaleString("mn-MN")} ₮`;
}

export function itemHeightM(item: CatalogItem) {
  if (item.heightCm && item.heightCm > 0) return item.heightCm / 100;
  if (item.category === "rug") return 0.012;
  return 0.4;
}
