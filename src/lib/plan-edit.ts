import { syncRoomSize, type AptRoom, type PlanWall } from "@/lib/apartment";
import { getItem } from "@/lib/catalog";
import { footprint, insideRoom } from "@/lib/geometry";
import type { Opening, WallId } from "@/lib/types";

export type SharedEdge = {
  aId: string;
  bId: string;
  aWall: PlanWall;
  bWall: PlanWall;
  start: number;
  end: number;
};

export type FitWarning = { roomId: string; text: string };

const MIN_SIDE = 1.15;
const SNAP = 0.34;
const MIN_SHARE = 0.8;

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

export function wallLength(room: AptRoom, wall: WallId) {
  return wall === "north" || wall === "south" ? room.widthM : room.depthM;
}

export function sharedEdge(a: AptRoom, b: AptRoom, tol = 0.08): SharedEdge | null {
  if (Math.abs(a.x + a.widthM - b.x) < tol) {
    const start = Math.max(a.z, b.z);
    const end = Math.min(a.z + a.depthM, b.z + b.depthM);
    if (end - start >= MIN_SHARE) return { aId: a.id, bId: b.id, aWall: "east", bWall: "west", start, end };
  }
  if (Math.abs(b.x + b.widthM - a.x) < tol) {
    const start = Math.max(a.z, b.z);
    const end = Math.min(a.z + a.depthM, b.z + b.depthM);
    if (end - start >= MIN_SHARE) return { aId: a.id, bId: b.id, aWall: "west", bWall: "east", start, end };
  }
  if (Math.abs(a.z + a.depthM - b.z) < tol) {
    const start = Math.max(a.x, b.x);
    const end = Math.min(a.x + a.widthM, b.x + b.widthM);
    if (end - start >= MIN_SHARE) return { aId: a.id, bId: b.id, aWall: "south", bWall: "north", start, end };
  }
  if (Math.abs(b.z + b.depthM - a.z) < tol) {
    const start = Math.max(a.x, b.x);
    const end = Math.min(a.x + a.widthM, b.x + b.widthM);
    if (end - start >= MIN_SHARE) return { aId: a.id, bId: b.id, aWall: "north", bWall: "south", start, end };
  }
  return null;
}

export function sharedEdges(rooms: AptRoom[]): SharedEdge[] {
  const edges: SharedEdge[] = [];
  for (let i = 0; i < rooms.length; i += 1) {
    for (let j = i + 1; j < rooms.length; j += 1) {
      const edge = sharedEdge(rooms[i], rooms[j]);
      if (edge) edges.push(edge);
    }
  }
  return edges;
}

export function wallShared(room: AptRoom, wall: WallId, rooms: AptRoom[]) {
  return rooms.some((other) => {
    if (other.id === room.id) return false;
    const edge = sharedEdge(room, other);
    return edge?.aWall === wall || (edge?.bId === room.id && edge.bWall === wall);
  });
}

function overlapAmount(a0: number, a1: number, b0: number, b1: number) {
  return Math.min(a1, b1) - Math.max(a0, b0);
}

export function magneticSnap(room: AptRoom, rooms: AptRoom[], threshold = SNAP) {
  let best: { x: number; z: number; dist: number; otherId: string } | null = null;
  for (const other of rooms) {
    if (other.id === room.id) continue;
    const candidates: { x: number; z: number; dist: number; share: number }[] = [];
    const eastGap = Math.abs(room.x + room.widthM - other.x);
    const westGap = Math.abs(other.x + other.widthM - room.x);
    const southGap = Math.abs(room.z + room.depthM - other.z);
    const northGap = Math.abs(other.z + other.depthM - room.z);
    const zShare = overlapAmount(room.z, room.z + room.depthM, other.z, other.z + other.depthM);
    const xShare = overlapAmount(room.x, room.x + room.widthM, other.x, other.x + other.widthM);
    if (eastGap < threshold && zShare >= MIN_SHARE) candidates.push({ x: other.x - room.widthM, z: room.z, dist: eastGap, share: zShare });
    if (westGap < threshold && zShare >= MIN_SHARE) candidates.push({ x: other.x + other.widthM, z: room.z, dist: westGap, share: zShare });
    if (southGap < threshold && xShare >= MIN_SHARE) candidates.push({ x: room.x, z: other.z - room.depthM, dist: southGap, share: xShare });
    if (northGap < threshold && xShare >= MIN_SHARE) candidates.push({ x: room.x, z: other.z + other.depthM, dist: northGap, share: xShare });
    for (const candidate of candidates) {
      let x = candidate.x;
      let z = candidate.z;
      if (Math.abs(z - other.z) < 0.16) z = other.z;
      if (Math.abs(z + room.depthM - (other.z + other.depthM)) < 0.16) z = other.z + other.depthM - room.depthM;
      if (Math.abs(x - other.x) < 0.16) x = other.x;
      if (Math.abs(x + room.widthM - (other.x + other.widthM)) < 0.16) x = other.x + other.widthM - room.widthM;
      if (!best || candidate.dist < best.dist) best = { x, z, dist: candidate.dist, otherId: other.id };
    }
  }
  if (!best) return { room, attachedTo: null as string | null };
  return { room: { ...room, x: best.x, z: best.z }, attachedTo: best.otherId };
}

export function roomsOverlap(a: AptRoom, b: AptRoom, gap = 0.02) {
  return a.x < b.x + b.widthM - gap && a.x + a.widthM > b.x + gap && a.z < b.z + b.depthM - gap && a.z + a.depthM > b.z + gap;
}

export function separateIfOverlapping(room: AptRoom, rooms: AptRoom[]) {
  let next = { ...room };
  for (const other of rooms) {
    if (other.id === room.id || !roomsOverlap(next, other)) continue;
    const pushLeft = next.x + next.widthM - other.x;
    const pushRight = other.x + other.widthM - next.x;
    const pushUp = next.z + next.depthM - other.z;
    const pushDown = other.z + other.depthM - next.z;
    const smallest = Math.min(pushLeft, pushRight, pushUp, pushDown);
    if (smallest === pushLeft) next = { ...next, x: other.x - next.widthM };
    else if (smallest === pushRight) next = { ...next, x: other.x + other.widthM };
    else if (smallest === pushUp) next = { ...next, z: other.z - next.depthM };
    else next = { ...next, z: other.z + other.depthM };
  }
  return next;
}

export function containFurniture(room: AptRoom): { room: AptRoom; warnings: FitWarning[] } {
  const warnings: FitWarning[] = [];
  const items = room.items.map((placed) => {
    const catalog = getItem(placed.catalogId);
    if (!catalog) return placed;
    const box = footprint(catalog, placed);
    const c = Math.abs(Math.cos(box.rotation));
    const s = Math.abs(Math.sin(box.rotation));
    const extX = box.hw * c + box.hd * s;
    const extZ = box.hw * s + box.hd * c;
    const fits = extX * 2 <= room.widthM - 0.04 && extZ * 2 <= room.depthM - 0.04;
    const minX = -room.widthM / 2 + extX + 0.02;
    const maxX = room.widthM / 2 - extX - 0.02;
    const minZ = -room.depthM / 2 + extZ + 0.02;
    const maxZ = room.depthM / 2 - extZ - 0.02;
    const x = fits ? Math.min(maxX, Math.max(minX, placed.x)) : 0;
    const z = fits ? Math.min(maxZ, Math.max(minZ, placed.z)) : 0;
    const next = { ...placed, x, z };
    if (!fits || !insideRoom(footprint(catalog, next), room.widthM, room.depthM, 0.01)) {
      warnings.push({ roomId: room.id, text: `${catalog.name} ${room.name}-д багтахгүй байна.` });
    }
    return next;
  });
  return { room: { ...room, items }, warnings };
}

function shiftFurniture(room: AptRoom, previous: AptRoom): AptRoom {
  const dx = previous.x + previous.widthM / 2 - (room.x + room.widthM / 2);
  const dz = previous.z + previous.depthM / 2 - (room.z + room.depthM / 2);
  return {
    ...room,
    items: room.items.map((item) => ({ ...item, x: item.x + dx, z: item.z + dz })),
  };
}

function clampOpenings(room: AptRoom): AptRoom {
  return {
    ...room,
    analysis: {
      ...room.analysis,
      openings: room.analysis.openings.map((opening) => {
        const length = wallLength(room, opening.wall);
        const widthM = Math.min(opening.widthM, Math.max(0.6, length - 0.3));
        const half = widthM / 2 / Math.max(length, 0.1);
        return { ...opening, widthM, offset: Math.min(1 - half - 0.04, Math.max(half + 0.04, opening.offset)) };
      }),
    },
  };
}

export function resizeRoomEdge(room: AptRoom, edge: WallId, world: number): { room: AptRoom; warnings: FitWarning[] } {
  let next = { ...room };
  if (edge === "west") {
    const east = room.x + room.widthM;
    const x = Math.min(world, east - MIN_SIDE);
    next = { ...next, x, widthM: east - x };
  } else if (edge === "east") {
    next = { ...next, widthM: Math.max(MIN_SIDE, world - room.x) };
  } else if (edge === "north") {
    const south = room.z + room.depthM;
    const z = Math.min(world, south - MIN_SIDE);
    next = { ...next, z, depthM: south - z };
  } else {
    next = { ...next, depthM: Math.max(MIN_SIDE, world - room.z) };
  }
  next = syncRoomSize(clampOpenings(shiftFurniture(next, room)));
  return containFurniture(next);
}

const NEXT_WALL: Record<WallId, WallId> = { north: "east", east: "south", south: "west", west: "north" };

export function rotateRoom90(room: AptRoom): { room: AptRoom; warnings: FitWarning[] } {
  const cx = room.x + room.widthM / 2;
  const cz = room.z + room.depthM / 2;
  const widthM = room.depthM;
  const depthM = room.widthM;
  const rotated: AptRoom = syncRoomSize({
    ...room,
    widthM,
    depthM,
    x: cx - widthM / 2,
    z: cz - depthM / 2,
    items: room.items.map((item) => ({
      ...item,
      x: -item.z,
      z: item.x,
      rotation: item.rotation - Math.PI / 2,
    })),
    analysis: {
      ...room.analysis,
      lightFrom: NEXT_WALL[room.analysis.lightFrom],
      openings: room.analysis.openings.map((opening) => ({ ...opening, wall: NEXT_WALL[opening.wall] })),
    },
  });
  return containFurniture(rotated);
}

function openingWorld(room: AptRoom, opening: Opening) {
  if (opening.wall === "north") return { x: room.x + opening.offset * room.widthM, z: room.z };
  if (opening.wall === "south") return { x: room.x + opening.offset * room.widthM, z: room.z + room.depthM };
  if (opening.wall === "west") return { x: room.x, z: room.z + opening.offset * room.depthM };
  return { x: room.x + room.widthM, z: room.z + opening.offset * room.depthM };
}

function offsetOnWall(room: AptRoom, wall: WallId, point: { x: number; z: number }) {
  if (wall === "north" || wall === "south") return (point.x - room.x) / Math.max(room.widthM, 0.1);
  return (point.z - room.z) / Math.max(room.depthM, 0.1);
}

function nearestWall(room: AptRoom, point: { x: number; z: number }) {
  const hits: { wall: WallId; dist: number; offset: number }[] = [
    { wall: "north", dist: Math.abs(point.z - room.z), offset: (point.x - room.x) / room.widthM },
    { wall: "south", dist: Math.abs(point.z - (room.z + room.depthM)), offset: (point.x - room.x) / room.widthM },
    { wall: "west", dist: Math.abs(point.x - room.x), offset: (point.z - room.z) / room.depthM },
    { wall: "east", dist: Math.abs(point.x - (room.x + room.widthM)), offset: (point.z - room.z) / room.depthM },
  ];
  hits.sort((a, b) => a.dist - b.dist);
  return hits[0];
}

function makeOpening(kind: Opening["kind"], wall: WallId, offset: number, length: number): Opening {
  const widthM = kind === "window" ? Math.min(1.3, length * 0.42) : kind === "passage" ? Math.min(1.1, length * 0.46) : 0.86;
  const half = widthM / 2 / Math.max(length, 0.1);
  return {
    id: uid(),
    kind,
    wall,
    offset: Math.min(1 - half - 0.04, Math.max(half + 0.04, offset)),
    widthM,
    heightM: kind === "window" ? 1.35 : 2.05,
    sillM: kind === "window" ? 0.9 : 0,
  };
}

function partnerOpening(rooms: AptRoom[], room: AptRoom, opening: Opening) {
  const point = openingWorld(room, opening);
  for (const other of rooms) {
    if (other.id === room.id) continue;
    const edge = sharedEdge(room, other);
    if (!edge) continue;
    const wall = edge.aId === room.id ? edge.aWall : edge.bWall;
    if (wall !== opening.wall) continue;
    const match = other.analysis.openings.find((entry) => {
      const otherPoint = openingWorld(other, entry);
      return Math.hypot(otherPoint.x - point.x, otherPoint.z - point.z) < 0.2;
    });
    if (match) return { room: other, opening: match };
  }
  return null;
}

export function placeOpening(rooms: AptRoom[], roomId: string, point: { x: number; z: number }, kind: Opening["kind"]) {
  const room = rooms.find((entry) => entry.id === roomId);
  if (!room) return { rooms, openingId: null as string | null };
  const hit = nearestWall(room, point);
  if (!hit || hit.dist > 0.45 || hit.offset < 0.06 || hit.offset > 0.94) return { rooms, openingId: null };
  const opening = makeOpening(kind, hit.wall, hit.offset, wallLength(room, hit.wall));
  const next = rooms.map((entry) =>
    entry.id === room.id ? { ...entry, analysis: { ...entry.analysis, openings: [...entry.analysis.openings, opening] } } : entry,
  );
  const host = next.find((entry) => entry.id === room.id)!;
  const neighbor = next.find((entry) => {
    if (entry.id === room.id) return false;
    const edge = sharedEdge(host, entry);
    if (!edge) return false;
    const wall = edge.aId === host.id ? edge.aWall : edge.bWall;
    return wall === opening.wall;
  });
  if (neighbor && kind !== "window") {
    const edge = sharedEdge(host, neighbor)!;
    const otherWall = edge.aId === neighbor.id ? edge.aWall : edge.bWall;
    const world = openingWorld(host, opening);
    const mirror = makeOpening(kind, otherWall, offsetOnWall(neighbor, otherWall, world), wallLength(neighbor, otherWall));
    return {
      rooms: next.map((entry) =>
        entry.id === neighbor.id ? { ...entry, analysis: { ...entry.analysis, openings: [...entry.analysis.openings, mirror] } } : entry,
      ),
      openingId: opening.id,
    };
  }
  return { rooms: next, openingId: opening.id };
}

export function moveOpening(rooms: AptRoom[], roomId: string, openingId: string, point: { x: number; z: number }) {
  const room = rooms.find((entry) => entry.id === roomId);
  const opening = room?.analysis.openings.find((entry) => entry.id === openingId);
  if (!room || !opening) return rooms;
  const partner = partnerOpening(rooms, room, opening);
  const length = wallLength(room, opening.wall);
  const half = opening.widthM / 2 / Math.max(length, 0.1);
  const offset = Math.min(1 - half - 0.04, Math.max(half + 0.04, offsetOnWall(room, opening.wall, point)));
  const moved = { ...opening, offset };
  return rooms.map((entry) => {
    if (entry.id === room.id) {
      return { ...entry, analysis: { ...entry.analysis, openings: entry.analysis.openings.map((item) => (item.id === openingId ? moved : item)) } };
    }
    if (partner && entry.id === partner.room.id) {
      const world = openingWorld(room, moved);
      const otherOffset = offsetOnWall(entry, partner.opening.wall, world);
      const otherLength = wallLength(entry, partner.opening.wall);
      const otherHalf = partner.opening.widthM / 2 / Math.max(otherLength, 0.1);
      const clamped = Math.min(1 - otherHalf - 0.04, Math.max(otherHalf + 0.04, otherOffset));
      return {
        ...entry,
        analysis: {
          ...entry.analysis,
          openings: entry.analysis.openings.map((item) => (item.id === partner.opening.id ? { ...item, offset: clamped } : item)),
        },
      };
    }
    return entry;
  });
}

export function removeOpening(rooms: AptRoom[], roomId: string, openingId: string) {
  const room = rooms.find((entry) => entry.id === roomId);
  const opening = room?.analysis.openings.find((entry) => entry.id === openingId);
  if (!room || !opening) return rooms;
  const partner = partnerOpening(rooms, room, opening);
  return rooms.map((entry) => {
    if (entry.id === room.id) {
      return { ...entry, analysis: { ...entry.analysis, openings: entry.analysis.openings.filter((item) => item.id !== openingId) } };
    }
    if (partner && entry.id === partner.room.id) {
      return { ...entry, analysis: { ...entry.analysis, openings: entry.analysis.openings.filter((item) => item.id !== partner.opening.id) } };
    }
    return entry;
  });
}

function remapOpenings(room: AptRoom, piece: AptRoom, axis: "x" | "z", cut: number, keepLow: boolean): Opening[] {
  const kept: Opening[] = [];
  for (const opening of room.analysis.openings) {
    const world = openingWorld(room, opening);
    if (axis === "x") {
      if (opening.wall === "north" || opening.wall === "south") {
        const inside = keepLow ? world.x <= cut + 0.01 : world.x >= cut - 0.01;
        if (!inside) continue;
        kept.push({ ...opening, id: uid(), offset: (world.x - piece.x) / piece.widthM });
      } else if ((opening.wall === "west" && keepLow) || (opening.wall === "east" && !keepLow)) {
        kept.push({ ...opening, id: uid() });
      }
    } else if (opening.wall === "west" || opening.wall === "east") {
      const inside = keepLow ? world.z <= cut + 0.01 : world.z >= cut - 0.01;
      if (!inside) continue;
      kept.push({ ...opening, id: uid(), offset: (world.z - piece.z) / piece.depthM });
    } else if ((opening.wall === "north" && keepLow) || (opening.wall === "south" && !keepLow)) {
      kept.push({ ...opening, id: uid() });
    }
  }
  return kept;
}

export function splitRoom(rooms: AptRoom[], roomId: string, axis: "x" | "z", at: number) {
  const room = rooms.find((entry) => entry.id === roomId);
  if (!room) return null;
  const cut = axis === "x" ? Math.min(room.x + room.widthM - MIN_SIDE, Math.max(room.x + MIN_SIDE, at)) : Math.min(room.z + room.depthM - MIN_SIDE, Math.max(room.z + MIN_SIDE, at));
  if (axis === "x" && (cut - room.x < MIN_SIDE || room.x + room.widthM - cut < MIN_SIDE)) return null;
  if (axis === "z" && (cut - room.z < MIN_SIDE || room.z + room.depthM - cut < MIN_SIDE)) return null;

  const low = syncRoomSize({
    ...room,
    widthM: axis === "x" ? cut - room.x : room.widthM,
    depthM: axis === "z" ? cut - room.z : room.depthM,
    items: [],
    analysis: { ...room.analysis, openings: [] },
  });
  const high = syncRoomSize({
    ...room,
    id: uid(),
    name: `${room.name} 2`,
    x: axis === "x" ? cut : room.x,
    z: axis === "z" ? cut : room.z,
    widthM: axis === "x" ? room.x + room.widthM - cut : room.widthM,
    depthM: axis === "z" ? room.z + room.depthM - cut : room.depthM,
    items: [],
    photo: null,
    analysis: { ...room.analysis, openings: [] },
  });

  const warnings: FitWarning[] = [];
  for (const placed of room.items) {
    const worldX = room.x + room.widthM / 2 + placed.x;
    const worldZ = room.z + room.depthM / 2 + placed.z;
    const toLow = axis === "x" ? worldX <= cut : worldZ <= cut;
    const host = toLow ? low : high;
    host.items.push({
      ...placed,
      x: worldX - (host.x + host.widthM / 2),
      z: worldZ - (host.z + host.depthM / 2),
    });
  }

  low.analysis.openings = remapOpenings(room, low, axis, cut, true);
  high.analysis.openings = remapOpenings(room, high, axis, cut, false);
  const doorLow = makeOpening("door", axis === "x" ? "east" : "south", 0.5, wallLength(low, axis === "x" ? "east" : "south"));
  const doorHigh = makeOpening("door", axis === "x" ? "west" : "north", 0.5, wallLength(high, axis === "x" ? "west" : "north"));
  low.analysis.openings.push(doorLow);
  high.analysis.openings.push(doorHigh);

  const fittedLow = containFurniture(clampOpenings(low));
  const fittedHigh = containFurniture(clampOpenings(high));
  warnings.push(...fittedLow.warnings, ...fittedHigh.warnings);
  return {
    rooms: rooms.flatMap((entry) => (entry.id === room.id ? [fittedLow.room, fittedHigh.room] : [entry])),
    warnings,
    newId: high.id,
  };
}

function rectUnion(a: AptRoom, b: AptRoom) {
  const edge = sharedEdge(a, b, 0.1);
  if (!edge) return null;
  const x = Math.min(a.x, b.x);
  const z = Math.min(a.z, b.z);
  const right = Math.max(a.x + a.widthM, b.x + b.widthM);
  const bottom = Math.max(a.z + a.depthM, b.z + b.depthM);
  const area = a.widthM * a.depthM + b.widthM * b.depthM;
  const union = (right - x) * (bottom - z);
  if (Math.abs(union - area) > 0.08) return null;
  return { x, z, widthM: right - x, depthM: bottom - z };
}

export function mergeRooms(rooms: AptRoom[], firstId: string, secondId: string) {
  const first = rooms.find((room) => room.id === firstId);
  const second = rooms.find((room) => room.id === secondId);
  if (!first || !second) return null;
  const box = rectUnion(first, second);
  if (!box) return null;
  const edge = sharedEdge(first, second, 0.1)!;
  const mergedBase: AptRoom = syncRoomSize({
    ...first,
    ...box,
    name: first.name,
    areaM2: box.widthM * box.depthM,
    items: [],
    analysis: { ...first.analysis, openings: [] },
  });
  const take = (room: AptRoom, wall: WallId) =>
    room.analysis.openings
      .filter((opening) => opening.wall !== wall)
      .map((opening) => {
        const world = openingWorld(room, opening);
        return { ...opening, id: uid(), offset: offsetOnWall(mergedBase, opening.wall, world) };
      });
  mergedBase.analysis.openings = [...take(first, edge.aWall), ...take(second, edge.bWall)];
  for (const room of [first, second]) {
    for (const placed of room.items) {
      mergedBase.items.push({
        ...placed,
        x: room.x + room.widthM / 2 + placed.x - (mergedBase.x + mergedBase.widthM / 2),
        z: room.z + room.depthM / 2 + placed.z - (mergedBase.z + mergedBase.depthM / 2),
      });
    }
  }
  const fitted = containFurniture(clampOpenings(mergedBase));
  return {
    rooms: rooms.filter((room) => room.id !== second.id).map((room) => (room.id === first.id ? fitted.room : room)),
    warnings: fitted.warnings,
    id: first.id,
  };
}

export function addSharedOpening(rooms: AptRoom[], roomId: string, kind: "door" | "passage") {
  const room = rooms.find((entry) => entry.id === roomId);
  if (!room) return rooms;
  const neighbor = rooms.find((entry) => entry.id !== room.id && sharedEdge(room, entry));
  if (!neighbor) return rooms;
  const edge = sharedEdge(room, neighbor)!;
  const mid = (edge.start + edge.end) / 2;
  const point = edge.aWall === "east" || edge.aWall === "west" ? { x: edge.aWall === "east" ? room.x + room.widthM : room.x, z: mid } : { x: mid, z: edge.aWall === "south" ? room.z + room.depthM : room.z };
  return placeOpening(rooms, room.id, point, kind).rooms;
}
