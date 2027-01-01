import { catalogTotal } from "@/lib/catalog";
import { defaultAnalysis } from "@/lib/planner";
import type { AptRoomType, Opening, PlacedItem, RoomAnalysis, StyleId, WallId } from "@/lib/types";
import { APT_ROOM_LABEL } from "@/lib/types";

export type PlanWall = WallId;

export type AptRoom = {
  id: string;
  type: AptRoomType;
  name: string;
  areaM2: number;
  x: number;
  z: number;
  widthM: number;
  depthM: number;
  analysis: RoomAnalysis;
  items: PlacedItem[];
  photo: string | null;
};

export type ApartmentState = {
  title: string;
  style: StyleId;
  rooms: AptRoom[];
  budgetMnt?: number;
};

const ASPECT: Record<AptRoomType, number> = {
  living: 1.28,
  bedroom: 1.16,
  kitchen: 1.42,
  kids: 1.12,
  office: 1.2,
  bath: 1.22,
  corridor: 3.8,
  balcony: 2.7,
};

const ORDER: AptRoomType[] = ["living", "kitchen", "bedroom", "kids", "office", "bath", "corridor", "balcony"];

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

export function dimsFor(type: AptRoomType, areaM2: number) {
  const aspect = ASPECT[type];
  const widthM = Math.sqrt(Math.max(areaM2, 1) * aspect);
  const depthM = areaM2 / widthM;
  return { widthM, depthM };
}

function analysisFor(type: AptRoomType, widthM: number, depthM: number): RoomAnalysis {
  const base = defaultAnalysis();
  const tiled = type === "kitchen" || type === "bath" || type === "balcony";
  return {
    ...base,
    aspectRatio: depthM / widthM,
    wallColor: type === "bath" ? "#e7eef0" : base.wallColor,
    floorColor: tiled ? "#d5d0c8" : base.floorColor,
    wallMaterial: "будагтай шавардлага",
    floorMaterial: tiled ? "хавтан" : "модон шал",
    openings: [],
  };
}

export function makeRoom(type: AptRoomType, areaM2: number, index: number): AptRoom {
  const { widthM, depthM } = dimsFor(type, areaM2);
  return {
    id: uid(),
    type,
    name: `${APT_ROOM_LABEL[type]} ${index}`,
    areaM2,
    x: 0,
    z: 0,
    widthM,
    depthM,
    analysis: analysisFor(type, widthM, depthM),
    items: [],
    photo: null,
  };
}

function overlaps(a: AptRoom, b: AptRoom, gap = 0.02) {
  return a.x < b.x + b.widthM - gap && a.x + a.widthM > b.x + gap && a.z < b.z + b.depthM - gap && a.z + a.depthM > b.z + gap;
}

function sharedWall(a: AptRoom, b: AptRoom): { wall: PlanWall; other: PlanWall; start: number; end: number } | null {
  const tol = 0.12;
  if (Math.abs(a.x + a.widthM - b.x) < tol) {
    const start = Math.max(a.z, b.z);
    const end = Math.min(a.z + a.depthM, b.z + b.depthM);
    if (end - start > 0.9) return { wall: "east", other: "west", start, end };
  }
  if (Math.abs(b.x + b.widthM - a.x) < tol) {
    const start = Math.max(a.z, b.z);
    const end = Math.min(a.z + a.depthM, b.z + b.depthM);
    if (end - start > 0.9) return { wall: "west", other: "east", start, end };
  }
  if (Math.abs(a.z + a.depthM - b.z) < tol) {
    const start = Math.max(a.x, b.x);
    const end = Math.min(a.x + a.widthM, b.x + b.widthM);
    if (end - start > 0.9) return { wall: "south", other: "north", start, end };
  }
  if (Math.abs(b.z + b.depthM - a.z) < tol) {
    const start = Math.max(a.x, b.x);
    const end = Math.min(a.x + a.widthM, b.x + b.widthM);
    if (end - start > 0.9) return { wall: "north", other: "south", start, end };
  }
  return null;
}

function wallLength(room: AptRoom, wall: PlanWall) {
  return wall === "north" || wall === "south" ? room.widthM : room.depthM;
}

function openingOn(room: AptRoom, wall: PlanWall, alongM: number, kind: Opening["kind"], widthM: number): Opening {
  const length = wallLength(room, wall);
  return {
    id: uid(),
    kind,
    wall,
    offset: Math.min(0.86, Math.max(0.14, alongM / Math.max(length, 0.1))),
    widthM,
    heightM: kind === "door" ? 2.05 : 1.35,
    sillM: kind === "door" ? 0 : 0.9,
  };
}

function exteriorWalls(room: AptRoom, rooms: AptRoom[]): PlanWall[] {
  const walls: PlanWall[] = ["north", "south", "east", "west"];
  return walls.filter((wall) => {
    return !rooms.some((other) => {
      if (other.id === room.id) return false;
      const shared = sharedWall(room, other);
      return shared?.wall === wall;
    });
  });
}

export function furnishOpenings(rooms: AptRoom[]): AptRoom[] {
  const next = rooms.map((room) => ({ ...room, analysis: { ...room.analysis, openings: [] as Opening[] } }));
  for (let i = 0; i < next.length; i += 1) {
    for (let j = i + 1; j < next.length; j += 1) {
      const a = next[i];
      const b = next[j];
      const shared = sharedWall(a, b);
      if (!shared) continue;
      const mid = (shared.start + shared.end) / 2;
      const aAlong = shared.wall === "east" || shared.wall === "west" ? mid - a.z : mid - a.x;
      const bAlong = shared.other === "east" || shared.other === "west" ? mid - b.z : mid - b.x;
      a.analysis.openings.push(openingOn(a, shared.wall, aAlong, "door", 0.86));
      b.analysis.openings.push(openingOn(b, shared.other, bAlong, "door", 0.86));
    }
  }
  for (const room of next) {
    const walls = exteriorWalls(room, next);
    const windowWall = walls.find((wall) => wall === "south") ?? walls.find((wall) => wall === "north") ?? walls[0];
    if (windowWall && room.type !== "corridor") {
      const length = wallLength(room, windowWall);
      room.analysis.openings.push(openingOn(room, windowWall, length * 0.5, "window", Math.min(1.6, length * 0.42)));
      room.analysis.lightFrom = windowWall;
    }
    if (!room.analysis.openings.some((opening) => opening.kind === "door")) {
      const doorWall = walls[0] ?? "west";
      room.analysis.openings.push(openingOn(room, doorWall, wallLength(room, doorWall) * 0.28, "door", 0.86));
    }
  }
  return next;
}

export function arrangeApartment(rooms: AptRoom[]): AptRoom[] {
  const prepared = rooms.map((room) => {
    const sized = dimsFor(room.type, room.areaM2);
    return { ...room, widthM: sized.widthM, depthM: sized.depthM, items: room.items ?? [] };
  });
  const balcony = prepared.filter((room) => room.type === "balcony");
  const corridor = prepared.filter((room) => room.type === "corridor");
  const rest = prepared
    .filter((room) => room.type !== "balcony" && room.type !== "corridor")
    .sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));

  const total = rest.reduce((sum, room) => sum + room.areaM2, 0) || 24;
  const targetW = Math.max(5.4, Math.sqrt(total) * 1.42);
  let x = 0;
  let z = 0;
  let rowH = 0;
  const placed: AptRoom[] = [];
  for (const room of rest) {
    if (x > 0 && x + room.widthM > targetW + 0.4) {
      x = 0;
      z += rowH;
      rowH = 0;
    }
    placed.push({ ...room, x, z });
    x += room.widthM;
    rowH = Math.max(rowH, room.depthM);
  }

  const bodyW = Math.max(...placed.map((room) => room.x + room.widthM), 4);
  const bodyD = Math.max(...placed.map((room) => room.z + room.depthM), 3);
  let cursorZ = bodyD;
  for (const hall of corridor) {
    const depthM = Math.max(1.15, hall.areaM2 / bodyW);
    placed.push({ ...hall, x: 0, z: cursorZ, widthM: bodyW, depthM, areaM2: bodyW * depthM });
    cursorZ += depthM;
  }

  const living = placed.find((room) => room.type === "living") ?? placed[0];
  for (const deck of balcony) {
    const widthM = Math.min(living?.widthM ?? 3.2, Math.max(2.2, deck.widthM));
    const depthM = Math.max(1.05, deck.areaM2 / widthM);
    placed.push({
      ...deck,
      x: living ? living.x : 0,
      z: living ? living.z + living.depthM : cursorZ,
      widthM,
      depthM,
      areaM2: widthM * depthM,
    });
  }

  return furnishOpenings(placed).map((room) => ({
    ...room,
    analysis: {
      ...room.analysis,
      aspectRatio: room.depthM / room.widthM,
    },
  }));
}

export function snapRoom(room: AptRoom, rooms: AptRoom[]) {
  let x = room.x;
  let z = room.z;
  for (const other of rooms) {
    if (other.id === room.id) continue;
    if (Math.abs(x + room.widthM - other.x) < 0.18) x = other.x - room.widthM;
    if (Math.abs(other.x + other.widthM - x) < 0.18) x = other.x + other.widthM;
    if (Math.abs(z + room.depthM - other.z) < 0.18) z = other.z - room.depthM;
    if (Math.abs(other.z + other.depthM - z) < 0.18) z = other.z + other.depthM;
    if (Math.abs(x - other.x) < 0.16) x = other.x;
    if (Math.abs(z - other.z) < 0.16) z = other.z;
  }
  return { ...room, x, z };
}

export function roomTotal(room: AptRoom) {
  return catalogTotal(room.items.map((item) => item.catalogId));
}

export function apartmentTotal(rooms: AptRoom[]) {
  return rooms.reduce((sum, room) => sum + roomTotal(room), 0);
}

export function apartmentBounds(rooms: AptRoom[]) {
  const minX = Math.min(...rooms.map((room) => room.x), 0);
  const minZ = Math.min(...rooms.map((room) => room.z), 0);
  const maxX = Math.max(...rooms.map((room) => room.x + room.widthM), 1);
  const maxZ = Math.max(...rooms.map((room) => room.z + room.depthM), 1);
  return { minX, minZ, maxX, maxZ, width: maxX - minX, depth: maxZ - minZ };
}

export function planThumbnail(rooms: AptRoom[]) {
  const bounds = apartmentBounds(rooms);
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 420;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.fillStyle = "#f6f1ea";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const pad = 28;
  const scale = Math.min((canvas.width - pad * 2) / bounds.width, (canvas.height - pad * 2) / bounds.depth);
  for (const room of rooms) {
    const x = pad + (room.x - bounds.minX) * scale;
    const y = pad + (room.z - bounds.minZ) * scale;
    ctx.fillStyle = room.type === "bath" ? "#d9e4e6" : room.type === "balcony" ? "#e7efe4" : "#fffaf6";
    ctx.strokeStyle = "#6d5646";
    ctx.lineWidth = 3;
    ctx.fillRect(x, y, room.widthM * scale, room.depthM * scale);
    ctx.strokeRect(x, y, room.widthM * scale, room.depthM * scale);
    ctx.fillStyle = "#2b241f";
    ctx.font = "16px sans-serif";
    ctx.fillText(room.name, x + 8, y + 22);
  }
  return canvas.toDataURL("image/jpeg", 0.82);
}

export function syncRoomSize(room: AptRoom): AptRoom {
  const areaM2 = Math.max(1, room.widthM * room.depthM);
  return {
    ...room,
    areaM2,
    analysis: { ...room.analysis, aspectRatio: room.depthM / Math.max(room.widthM, 0.1) },
  };
}

export function roomsOverlap(rooms: AptRoom[]) {
  for (let i = 0; i < rooms.length; i += 1) {
    for (let j = i + 1; j < rooms.length; j += 1) {
      if (overlaps(rooms[i], rooms[j])) return true;
    }
  }
  return false;
}
