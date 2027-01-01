import type { CatalogItem, PlacedItem, WallId } from "@/lib/types";
import { itemHeightM } from "@/lib/types";

export type Box = {
  x: number;
  z: number;
  hw: number;
  hd: number;
  rotation: number;
};

export function footprint(item: CatalogItem, placed: PlacedItem): Box {
  return {
    x: placed.x,
    z: placed.z,
    hw: item.widthCm / 200,
    hd: item.depthCm / 200,
    rotation: placed.rotation,
  };
}

function corners(box: Box) {
  const c = Math.cos(box.rotation);
  const s = Math.sin(box.rotation);
  const pts: [number, number][] = [
    [-box.hw, -box.hd],
    [box.hw, -box.hd],
    [box.hw, box.hd],
    [-box.hw, box.hd],
  ];
  return pts.map(([x, z]) => [box.x + x * c - z * s, box.z + x * s + z * c] as [number, number]);
}

function axes(box: Box) {
  const c = Math.cos(box.rotation);
  const s = Math.sin(box.rotation);
  return [
    [c, s],
    [-s, c],
  ] as [number, number][];
}

function project(pts: [number, number][], axis: [number, number]) {
  let min = Infinity;
  let max = -Infinity;
  for (const [x, z] of pts) {
    const d = x * axis[0] + z * axis[1];
    min = Math.min(min, d);
    max = Math.max(max, d);
  }
  return { min, max };
}

export function overlaps(a: Box, b: Box, pad = 0.02) {
  const aa = { ...a, hw: a.hw + pad, hd: a.hd + pad };
  const bb = { ...b, hw: b.hw + pad, hd: b.hd + pad };
  const ptsA = corners(aa);
  const ptsB = corners(bb);
  for (const axis of [...axes(aa), ...axes(bb)]) {
    const pa = project(ptsA, axis);
    const pb = project(ptsB, axis);
    if (pa.max < pb.min || pb.max < pa.min) return false;
  }
  return true;
}

export function insideRoom(box: Box, widthM: number, lengthM: number, margin = 0.02) {
  return corners(box).every(
    ([x, z]) =>
      x >= -widthM / 2 + margin &&
      x <= widthM / 2 - margin &&
      z >= -lengthM / 2 + margin &&
      z <= lengthM / 2 - margin,
  );
}

export function collides(
  candidate: Box,
  others: Box[],
  widthM: number,
  lengthM: number,
) {
  if (!insideRoom(candidate, widthM, lengthM)) return true;
  return others.some((other) => overlaps(candidate, other));
}

export function snapToWall(
  box: Box,
  widthM: number,
  lengthM: number,
  threshold = 0.14,
): { x: number; z: number; rotation: number } {
  const quarter = Math.PI / 2;
  const nearest = Math.round(box.rotation / quarter) * quarter;
  const aligned = Math.abs(box.rotation - nearest) < 0.08;
  const rotation = aligned ? nearest : box.rotation;
  const c = Math.abs(Math.cos(rotation));
  const s = Math.abs(Math.sin(rotation));
  const extX = box.hw * c + box.hd * s;
  const extZ = box.hw * s + box.hd * c;
  let x = box.x;
  let z = box.z;
  const left = x - extX + widthM / 2;
  const right = widthM / 2 - (x + extX);
  const back = z - extZ + lengthM / 2;
  const front = lengthM / 2 - (z + extZ);
  if (left < threshold && left <= right) x = -widthM / 2 + extX + 0.01;
  else if (right < threshold) x = widthM / 2 - extX - 0.01;
  if (back < threshold && back <= front) z = -lengthM / 2 + extZ + 0.01;
  else if (front < threshold) z = lengthM / 2 - extZ - 0.01;
  return { x, z, rotation };
}

export function wallPoint(wall: WallId, offset: number, widthM: number, lengthM: number) {
  const t = Math.min(0.92, Math.max(0.08, offset));
  if (wall === "north") return { x: -widthM / 2 + t * widthM, z: -lengthM / 2, rot: 0 };
  if (wall === "south") return { x: -widthM / 2 + t * widthM, z: lengthM / 2, rot: Math.PI };
  if (wall === "west") return { x: -widthM / 2, z: -lengthM / 2 + t * lengthM, rot: Math.PI / 2 };
  return { x: widthM / 2, z: -lengthM / 2 + t * lengthM, rot: -Math.PI / 2 };
}

export function visualHeight(item: CatalogItem) {
  return itemHeightM(item);
}
