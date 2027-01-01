import type { RoomAnalysis, WallId } from "@/lib/types";
import { defaultAnalysis } from "@/lib/planner";

export async function fileToDataUrl(file: Blob, max = 1280) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.82);
}

export async function thumbFromDataUrl(dataUrl: string) {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  return fileToDataUrl(blob, 420);
}

function average(data: Uint8ClampedArray, width: number, y0: number, y1: number) {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let y = y0; y < y1; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const i = (y * width + x) * 4;
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      n += 1;
    }
  }
  const hex = (v: number) => Math.round(v / Math.max(1, n)).toString(16).padStart(2, "0");
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

export async function analyzeLocally(dataUrl: string): Promise<RoomAnalysis> {
  const base = defaultAnalysis();
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  const canvas = document.createElement("canvas");
  const width = 80;
  const height = Math.max(40, Math.round((image.height / image.width) * width));
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return base;
  ctx.drawImage(image, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const wallColor = average(pixels, width, 2, Math.round(height * 0.38));
  const floorColor = average(pixels, width, Math.round(height * 0.68), height - 1);
  let left = 0;
  let right = 0;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const i = (y * width + x) * 4;
      const lum = pixels[i] + pixels[i + 1] + pixels[i + 2];
      if (x < width / 2) left += lum;
      else right += lum;
    }
  }
  const lightFrom: WallId = left > right * 1.08 ? "west" : right > left * 1.08 ? "east" : "north";
  return {
    ...base,
    wallColor,
    floorColor,
    lightFrom,
    source: "local",
    openings: base.openings.map((opening) =>
      opening.kind === "window" ? { ...opening, wall: lightFrom === "north" ? "north" : lightFrom } : opening,
    ),
  };
}
