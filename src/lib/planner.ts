import { CATALOG, styleScore } from "@/lib/catalog";
import { collides, footprint, insideRoom } from "@/lib/geometry";
import type {
  CatalogItem,
  Category,
  PlacedItem,
  AptRoomType,
  RoomAnalysis,
  StyleId,
  WallId,
} from "@/lib/types";
import { roomSize } from "@/lib/types";

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function fits(item: CatalogItem, widthM: number, lengthM: number) {
  const w = item.widthCm / 100;
  const d = item.depthCm / 100;
  const short = Math.min(widthM, lengthM);
  const long = Math.max(widthM, lengthM);
  if (item.category === "sofa" && (Math.min(w, d) < 0.75 || Math.min(w, d) > 1.15)) return false;
  if ((item.category === "sofa" || item.category === "bed") && Math.max(w, d) > short - 0.35) return false;
  return Math.min(w, d) < short - 0.4 && Math.max(w, d) < long - 0.28;
}

function pick(
  category: Category,
  style: StyleId,
  widthM: number,
  lengthM: number,
  used: Set<string>,
  preferSmall = false,
) {
  const options = CATALOG.filter(
    (item) => item.category === category && !used.has(item.id) && fits(item, widthM, lengthM),
  ).sort((a, b) => {
    const styleDiff = styleScore(b, style) - styleScore(a, style);
    if (styleDiff) return styleDiff;
    const areaA = a.widthCm * a.depthCm;
    const areaB = b.widthCm * b.depthCm;
    return preferSmall ? areaA - areaB : areaB - areaA;
  });
  return options[0] ?? null;
}

function wallFacing(analysis: RoomAnalysis): WallId {
  return analysis.lightFrom;
}

function opposite(wall: WallId): WallId {
  if (wall === "north") return "south";
  if (wall === "south") return "north";
  if (wall === "east") return "west";
  return "east";
}

function against(
  wall: WallId,
  item: CatalogItem,
  widthM: number,
  lengthM: number,
  along = 0.5,
) {
  const d = item.depthCm / 100;
  const gap = 0.04;
  if (wall === "south") {
    return { x: -widthM / 2 + along * widthM, z: lengthM / 2 - d / 2 - gap, rotation: Math.PI };
  }
  if (wall === "north") {
    return { x: -widthM / 2 + along * widthM, z: -lengthM / 2 + d / 2 + gap, rotation: 0 };
  }
  if (wall === "west") {
    return { x: -widthM / 2 + d / 2 + gap, z: -lengthM / 2 + along * lengthM, rotation: Math.PI / 2 };
  }
  return { x: widthM / 2 - d / 2 - gap, z: -lengthM / 2 + along * lengthM, rotation: -Math.PI / 2 };
}

function doorWall(analysis: RoomAnalysis): WallId {
  return analysis.openings.find((o) => o.kind === "door")?.wall ?? "west";
}

export function planLayout(input: {
  areaM2: number;
  analysis: RoomAnalysis;
  roomType: AptRoomType;
  style: StyleId;
}): PlacedItem[] {
  const { widthM, lengthM } = roomSize(input.areaM2, input.analysis.aspectRatio);
  const used = new Set<string>();
  const placed: PlacedItem[] = [];
  const boxes: ReturnType<typeof footprint>[] = [];
  const windowWall = wallFacing(input.analysis);
  const sofaWall = opposite(windowWall);
  const door = doorWall(input.analysis);

  const tryPlace = (item: CatalogItem | null, pose: { x: number; z: number; rotation: number }) => {
    if (!item) return false;
    const next: PlacedItem = { instanceId: uid(), catalogId: item.id, ...pose };
    const box = footprint(item, next);
    if (!insideRoom(box, widthM, lengthM, 0.03)) return false;
    if (item.category !== "rug" && collides(box, boxes.filter((_, i) => placed[i]?.catalogId && CATALOG.find((c) => c.id === placed[i].catalogId)?.category !== "rug"), widthM, lengthM)) {
      return false;
    }
    placed.push(next);
    boxes.push(box);
    used.add(item.id);
    return true;
  };

  const placeAgainst = (item: CatalogItem | null, wall: WallId, alongs = [0.5, 0.32, 0.68, 0.22, 0.78]) => {
    if (!item) return false;
    for (const along of alongs) {
      if (tryPlace(item, against(wall, item, widthM, lengthM, along))) return true;
    }
    return false;
  };

  const sideWalls = (["east", "west", "north", "south"] as WallId[]).filter(
    (wall) => wall !== door && wall !== sofaWall,
  );

  if (input.roomType === "living" || input.roomType === "kids") {
    const rug = pick("rug", input.style, widthM, lengthM, used, true);
    if (rug) tryPlace(rug, { x: 0, z: 0.1, rotation: 0 });
    const sofa = pick("sofa", input.style, widthM, lengthM, used, input.areaM2 < 24);
    placeAgainst(sofa, sofaWall === door ? opposite(door) : sofaWall);
    const tv = pick("tv", input.style, widthM, lengthM, used, true);
    const tvWalls = [opposite(sofaWall), windowWall, "north", "south", "east", "west"] as WallId[];
    for (const wall of tvWalls) {
      if (wall === door) continue;
      if (placeAgainst(tv, wall)) break;
    }
    const table = pick("table", input.style, widthM, lengthM, used, true);
    if (table) tryPlace(table, { x: 0, z: 0.15, rotation: 0 });
    const lamp = pick("lamp", input.style, widthM, lengthM, used, true);
    if (lamp) {
      const spots = [
        { x: widthM / 2 - 0.32, z: lengthM / 2 - 0.38, rotation: 0 },
        { x: -widthM / 2 + 0.32, z: lengthM / 2 - 0.38, rotation: 0 },
        { x: widthM / 2 - 0.32, z: -0.2, rotation: 0 },
      ];
      for (const spot of spots) {
        if (tryPlace(lamp, spot)) break;
      }
    }
    const plant = pick("plant", input.style, widthM, lengthM, used, true);
    if (plant) tryPlace(plant, { x: -widthM / 2 + 0.28, z: -lengthM / 2 + 0.28, rotation: 0 });
    if (input.roomType === "kids") {
      placeAgainst(pick("desk", input.style, widthM, lengthM, used, true), sideWalls[0] ?? "east");
      const chair = pick("chair", input.style, widthM, lengthM, used, true);
      if (chair) tryPlace(chair, { x: 0.4, z: -lengthM / 2 + 0.9, rotation: 0 });
    }
  } else if (input.roomType === "bedroom") {
    const bed = pick("bed", input.style, widthM, lengthM, used);
    placeAgainst(bed, sofaWall === door ? opposite(door) : sofaWall);
    placeAgainst(pick("wardrobe", input.style, widthM, lengthM, used), sideWalls[0] ?? "east", [0.28, 0.7]);
    const rug = pick("rug", input.style, widthM, lengthM, used, true);
    if (rug) tryPlace(rug, { x: 0, z: 0.4, rotation: 0 });
    const lamp = pick("lamp", input.style, widthM, lengthM, used, true);
    if (lamp) tryPlace(lamp, { x: widthM / 2 - 0.32, z: -lengthM / 2 + 0.4, rotation: 0 });
  } else if (input.roomType === "office") {
    placeAgainst(pick("desk", input.style, widthM, lengthM, used), windowWall === door ? opposite(door) : windowWall);
    const chair = pick("chair", input.style, widthM, lengthM, used, true);
    if (chair) tryPlace(chair, { x: 0, z: 0.2, rotation: Math.PI });
    placeAgainst(pick("shelf", input.style, widthM, lengthM, used, true), sideWalls[0] ?? "east");
    const lamp = pick("lamp", input.style, widthM, lengthM, used, true);
    if (lamp) tryPlace(lamp, { x: -widthM / 2 + 0.35, z: lengthM / 2 - 0.4, rotation: 0 });
    const plant = pick("plant", input.style, widthM, lengthM, used, true);
    if (plant) tryPlace(plant, { x: widthM / 2 - 0.28, z: -lengthM / 2 + 0.28, rotation: 0 });
  } else if (input.roomType === "bath") {
    return placed;
  } else if (input.roomType === "corridor") {
    placeAgainst(pick("shelf", input.style, widthM, lengthM, used, true), sideWalls[0] ?? "east");
  } else if (input.roomType === "balcony") {
    const plant = pick("plant", input.style, widthM, lengthM, used, true);
    if (plant) tryPlace(plant, { x: 0, z: 0, rotation: 0 });
  } else {
    const table = pick("table", input.style, widthM, lengthM, used, true);
    if (table) tryPlace(table, { x: 0, z: 0, rotation: 0 });
    const chair = pick("chair", input.style, widthM, lengthM, used, true);
    if (chair) {
      tryPlace(chair, { x: -0.45, z: 0.55, rotation: Math.PI });
      const chair2 = pick("chair", input.style, widthM, lengthM, used, true);
      if (chair2) tryPlace(chair2, { x: 0.45, z: -0.55, rotation: 0 });
    }
    placeAgainst(pick("shelf", input.style, widthM, lengthM, used, true), sideWalls[0] ?? "east");
    const plant = pick("plant", input.style, widthM, lengthM, used, true);
    if (plant) tryPlace(plant, { x: widthM / 2 - 0.3, z: lengthM / 2 - 0.3, rotation: 0 });
  }

  return placed;
}

export function defaultAnalysis(): RoomAnalysis {
  return {
    aspectRatio: 1.35,
    ceilingM: 2.7,
    wallColor: "#e7e0d6",
    floorColor: "#c4a484",
    wallMaterial: "будаг",
    floorMaterial: "модон шал",
    lightFrom: "north",
    currentStyle: "тодорхойгүй",
    source: "local",
    openings: [
      { id: "win-1", kind: "window", wall: "north", offset: 0.5, widthM: 1.4, heightM: 1.4, sillM: 0.9 },
      { id: "door-1", kind: "door", wall: "west", offset: 0.22, widthM: 0.9, heightM: 2.05, sillM: 0 },
    ],
  };
}
