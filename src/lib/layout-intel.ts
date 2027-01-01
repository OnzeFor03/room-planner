import type { AptRoom } from "@/lib/apartment";
import { CATALOG, getItem } from "@/lib/catalog";
import { collides, footprint, insideRoom, overlaps, type Box } from "@/lib/geometry";
import { planLayout } from "@/lib/planner";
import type { CatalogItem, PlacedItem, StyleId, WallId } from "@/lib/types";
import { itemHeightM } from "@/lib/types";

export type Guide = { axis: "x" | "z"; at: number };
export type WallDistances = { north: number; south: number; east: number; west: number };
export type SnapResult = {
  x: number;
  z: number;
  rotation: number;
  guides: Guide[];
  distances: WallDistances;
};

export type LayoutWarning = {
  kind: "collision" | "walkway" | "door" | "window" | "swing";
  text: string;
};

export type RoomScore = {
  roomId: string;
  name: string;
  score: number;
  tips: string[];
};

const WALL_SNAP = 0.22;
const ALIGN_SNAP = 0.08;

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function extents(box: Box) {
  const c = Math.abs(Math.cos(box.rotation));
  const s = Math.abs(Math.sin(box.rotation));
  return {
    x: box.hw * c + box.hd * s,
    z: box.hw * s + box.hd * c,
  };
}

export function wallDistances(box: Box, widthM: number, depthM: number): WallDistances {
  const ext = extents(box);
  return {
    west: box.x - ext.x + widthM / 2,
    east: widthM / 2 - (box.x + ext.x),
    north: box.z - ext.z + depthM / 2,
    south: depthM / 2 - (box.z + ext.z),
  };
}

function backRotation(wall: WallId) {
  if (wall === "north") return 0;
  if (wall === "south") return Math.PI;
  if (wall === "west") return Math.PI / 2;
  return -Math.PI / 2;
}

function nearestWall(distances: WallDistances): WallId | null {
  const entries = Object.entries(distances) as [WallId, number][];
  entries.sort((a, b) => a[1] - b[1]);
  return entries[0][1] < WALL_SNAP ? entries[0][0] : null;
}

export function snapPlacement(
  room: AptRoom,
  item: CatalogItem,
  pose: { x: number; z: number; rotation: number },
  others: PlacedItem[],
): SnapResult {
  let rotation = pose.rotation;
  let box = footprint(item, { instanceId: "", catalogId: item.id, ...pose, rotation });
  let distances = wallDistances(box, room.widthM, room.depthM);
  const wall = nearestWall(distances);
  if (wall && item.category !== "rug" && item.category !== "plant") {
    rotation = backRotation(wall);
    box = footprint(item, { instanceId: "", catalogId: item.id, x: pose.x, z: pose.z, rotation });
  }

  const ext = extents(box);
  let x = pose.x;
  let z = pose.z;
  const guides: Guide[] = [];
  distances = wallDistances({ ...box, x, z, rotation }, room.widthM, room.depthM);

  if (distances.west < WALL_SNAP && distances.west <= distances.east) {
    x = -room.widthM / 2 + ext.x + 0.02;
    guides.push({ axis: "x", at: -room.widthM / 2 });
  } else if (distances.east < WALL_SNAP) {
    x = room.widthM / 2 - ext.x - 0.02;
    guides.push({ axis: "x", at: room.widthM / 2 });
  }
  if (distances.north < WALL_SNAP && distances.north <= distances.south) {
    z = -room.depthM / 2 + ext.z + 0.02;
    guides.push({ axis: "z", at: -room.depthM / 2 });
  } else if (distances.south < WALL_SNAP) {
    z = room.depthM / 2 - ext.z - 0.02;
    guides.push({ axis: "z", at: room.depthM / 2 });
  }

  const self = { ...box, x, z, rotation };
  const selfExt = extents(self);
  for (const other of others) {
    const catalog = getItem(other.catalogId);
    if (!catalog || catalog.category === "rug") continue;
    const otherBox = footprint(catalog, other);
    const otherExt = extents(otherBox);
    const alignX = [
      otherBox.x,
      otherBox.x - otherExt.x + selfExt.x,
      otherBox.x + otherExt.x - selfExt.x,
    ];
    const alignZ = [
      otherBox.z,
      otherBox.z - otherExt.z + selfExt.z,
      otherBox.z + otherExt.z - selfExt.z,
    ];
    for (const candidate of alignX) {
      if (Math.abs(x - candidate) < ALIGN_SNAP) {
        x = candidate;
        guides.push({ axis: "x", at: candidate });
        break;
      }
    }
    for (const candidate of alignZ) {
      if (Math.abs(z - candidate) < ALIGN_SNAP) {
        z = candidate;
        guides.push({ axis: "z", at: candidate });
        break;
      }
    }
  }

  const placed = footprint(item, { instanceId: "", catalogId: item.id, x, z, rotation });
  return { x, z, rotation, guides, distances: wallDistances(placed, room.widthM, room.depthM) };
}

function openingBand(room: AptRoom, wall: WallId, offset: number, widthM: number, depth: number): Box {
  const along = wall === "north" || wall === "south" ? room.widthM : room.depthM;
  const center = -along / 2 + offset * along;
  if (wall === "north") return { x: center, z: -room.depthM / 2 + depth / 2, hw: widthM / 2, hd: depth / 2, rotation: 0 };
  if (wall === "south") return { x: center, z: room.depthM / 2 - depth / 2, hw: widthM / 2, hd: depth / 2, rotation: 0 };
  if (wall === "west") return { x: -room.widthM / 2 + depth / 2, z: center, hw: depth / 2, hd: widthM / 2, rotation: 0 };
  return { x: room.widthM / 2 - depth / 2, z: center, hw: depth / 2, hd: widthM / 2, rotation: 0 };
}

function solidItems(room: AptRoom) {
  return room.items.flatMap((placed) => {
    const item = getItem(placed.catalogId);
    if (!item || item.category === "rug") return [];
    return [{ placed, item, box: footprint(item, placed) }];
  });
}

export function roomWarnings(room: AptRoom): LayoutWarning[] {
  const warnings: LayoutWarning[] = [];
  const solids = solidItems(room);
  for (let i = 0; i < solids.length; i += 1) {
    if (!insideRoom(solids[i].box, room.widthM, room.depthM, 0.01)) {
      warnings.push({ kind: "collision", text: `${solids[i].item.name} өрөөний хилээс гарсан байна.` });
    }
    for (let j = i + 1; j < solids.length; j += 1) {
      if (overlaps(solids[i].box, solids[j].box, 0.01)) {
        warnings.push({ kind: "collision", text: `${solids[i].item.name} болон ${solids[j].item.name} давхцаж байна.` });
      } else if (overlaps(solids[i].box, solids[j].box, 0.3)) {
        warnings.push({ kind: "walkway", text: `${solids[i].item.name}, ${solids[j].item.name} хоёрын хоорондох явах зай 60 см-ээс бага байна.` });
      } else if (overlaps(solids[i].box, solids[j].box, 0.4)) {
        warnings.push({ kind: "walkway", text: `${solids[i].item.name}, ${solids[j].item.name} хоёрын хоорондох явах зай 80 см хүрэхгүй байна.` });
      }
    }
  }

  for (const opening of room.analysis.openings) {
    const passage = opening.kind === "door" || opening.kind === "passage";
    const swing = opening.kind === "door" ? openingBand(room, opening.wall, opening.offset, opening.widthM, opening.widthM) : null;
    const block = openingBand(room, opening.wall, opening.offset, opening.widthM, passage ? 0.45 : 0.38);
    for (const entry of solids) {
      if (swing && overlaps(entry.box, swing, 0)) {
        warnings.push({ kind: "swing", text: `${entry.item.name} хаалганы нээгдэх зайг хааж байна.` });
      } else if (overlaps(entry.box, block, 0)) {
        if (opening.kind === "door") warnings.push({ kind: "door", text: `${entry.item.name} хаалгыг хааж байна.` });
        if (opening.kind === "passage") warnings.push({ kind: "door", text: `${entry.item.name} нээлттэй гарцыг хааж байна.` });
        if (opening.kind === "window" && itemHeightM(entry.item) > opening.sillM + 0.05) {
          warnings.push({ kind: "window", text: `${entry.item.name} цонхыг хааж байна.` });
        }
      }
    }
  }
  return warnings;
}

export function scoreRoom(room: AptRoom): RoomScore {
  const warnings = roomWarnings(room);
  let score = 100;
  const tips: string[] = [];
  for (const warning of warnings) {
    if (warning.kind === "collision") score -= 18;
    else if (warning.kind === "door" || warning.kind === "swing") score -= 16;
    else if (warning.kind === "window") score -= 14;
    else score -= warning.text.includes("60") ? 12 : 6;
    if (!tips.includes(warning.text)) tips.push(warning.text);
  }
  if (room.items.length === 0 && room.type !== "bath") {
    score -= 8;
    tips.push("Энэ өрөөнд тавилга байхгүй байна. Автоматаар тохижуулах эсвэл шүүгээнээс тавилга байрлуулна уу.");
  }
  if (tips.length === 0) tips.push("Зохион байгуулалт цэвэр байна. Явах зай, хаалга, цонх чөлөөтэй.");
  return { roomId: room.id, name: room.name, score: Math.max(0, Math.min(100, score)), tips: tips.slice(0, 3) };
}

export function alternativesFor(item: CatalogItem) {
  return CATALOG.filter((entry) => {
    if (entry.id === item.id || entry.category !== item.category) return false;
    const widthClose = Math.abs(entry.widthCm - item.widthCm) / Math.max(item.widthCm, 1) <= 0.18;
    const depthClose = Math.abs(entry.depthCm - item.depthCm) / Math.max(item.depthCm, 1) <= 0.18;
    return widthClose && depthClose;
  }).sort((a, b) => a.priceMnt - b.priceMnt);
}

function itemTotal(items: PlacedItem[]) {
  return items.reduce((sum, placed) => sum + (getItem(placed.catalogId)?.priceMnt ?? 0), 0);
}

function cheaperSwap(items: PlacedItem[], style: StyleId): { index: number; next: CatalogItem } | null {
  let bestIndex = -1;
  let bestNext: CatalogItem | null = null;
  let bestSave = 0;
  items.forEach((placed, index) => {
    const current = getItem(placed.catalogId);
    if (!current) return;
    const cheaper = alternativesFor(current)
      .filter((entry) => entry.priceMnt < current.priceMnt)
      .sort((a, b) => Number(b.styles.includes(style)) - Number(a.styles.includes(style)) || a.priceMnt - b.priceMnt)[0];
    if (!cheaper) return;
    const save = current.priceMnt - cheaper.priceMnt;
    if (save > bestSave) {
      bestIndex = index;
      bestNext = cheaper;
      bestSave = save;
    }
  });
  if (bestIndex < 0 || !bestNext) return null;
  return { index: bestIndex, next: bestNext };
}

export function furnishRoom(room: AptRoom, style: StyleId, budgetMnt: number): PlacedItem[] {
  if (room.type === "bath") return [];
  let items = planLayout({
    areaM2: room.widthM * room.depthM,
    analysis: { ...room.analysis, aspectRatio: room.depthM / Math.max(room.widthM, 0.1) },
    roomType: room.type,
    style,
  });
  let guard = 0;
  while (itemTotal(items) > budgetMnt && guard < 24) {
    const swap = cheaperSwap(items, style);
    if (swap) {
      items = items.map((placed, index) => (index === swap.index ? { ...placed, catalogId: swap.next.id } : placed));
    } else {
      const removable = [...items].sort((a, b) => (getItem(b.catalogId)?.priceMnt ?? 0) - (getItem(a.catalogId)?.priceMnt ?? 0));
      const drop = removable.find((placed) => {
        const category = getItem(placed.catalogId)?.category;
        return category === "plant" || category === "lamp" || category === "rug" || category === "decor";
      }) ?? removable[0];
      if (!drop) break;
      items = items.filter((placed) => placed.instanceId !== drop.instanceId);
    }
    guard += 1;
  }
  return items;
}

export function furnishApartment(rooms: AptRoom[], style: StyleId, budgetMnt: number) {
  const area = rooms.reduce((sum, room) => sum + room.areaM2, 0) || 1;
  return rooms.map((room) => ({
    ...room,
    items: furnishRoom(room, style, Math.max(0, budgetMnt * (room.areaM2 / area))),
  }));
}

export function loosenRoom(room: AptRoom): PlacedItem[] {
  const ranked = [...room.items].sort((a, b) => {
    const rank = (id: string) => {
      const category = getItem(id)?.category;
      if (category === "plant" || category === "lamp" || category === "decor") return 0;
      if (category === "rug") return 1;
      return 2;
    };
    return rank(a.catalogId) - rank(b.catalogId);
  });
  const drop = ranked.find((placed) => {
    const category = getItem(placed.catalogId)?.category;
    return category === "plant" || category === "lamp" || category === "decor" || category === "rug";
  });
  if (drop) return room.items.filter((placed) => placed.instanceId !== drop.instanceId);
  return room.items;
}

export function placeNearOpening(room: AptRoom, category: CatalogItem["category"], kind: "window" | "door") {
  const opening = room.analysis.openings.find((entry) => entry.kind === kind);
  const item = CATALOG.find((entry) => entry.category === category);
  if (!opening || !item) return null;
  const wall = opening.wall;
  const along = wall === "north" || wall === "south" ? room.widthM : room.depthM;
  const center = -along / 2 + opening.offset * along;
  const depth = item.depthCm / 100;
  let pose = { x: 0, z: 0, rotation: backRotation(wall) };
  if (wall === "north") pose = { x: center, z: -room.depthM / 2 + depth / 2 + 0.55, rotation: 0 };
  if (wall === "south") pose = { x: center, z: room.depthM / 2 - depth / 2 - 0.55, rotation: Math.PI };
  if (wall === "west") pose = { x: -room.widthM / 2 + depth / 2 + 0.55, z: center, rotation: Math.PI / 2 };
  if (wall === "east") pose = { x: room.widthM / 2 - depth / 2 - 0.55, z: center, rotation: -Math.PI / 2 };
  const placed: PlacedItem = { instanceId: uid(), catalogId: item.id, ...pose };
  const box = footprint(item, placed);
  const others = solidItems(room).map((entry) => entry.box);
  if (collides(box, others, room.widthM, room.depthM)) return null;
  return placed;
}

export function canPlace(room: AptRoom, item: CatalogItem, pose: { x: number; z: number; rotation: number }, ignoreId?: string) {
  const box = footprint(item, { instanceId: "", catalogId: item.id, ...pose });
  const others = room.items.flatMap((placed) => {
    if (placed.instanceId === ignoreId) return [];
    const other = getItem(placed.catalogId);
    if (!other || other.category === "rug" || item.category === "rug") return [];
    return [footprint(other, placed)];
  });
  return !collides(box, others, room.widthM, room.depthM);
}
