import { assetPath } from "@/lib/asset";
import type { CatalogItem } from "@/lib/types";

function modelFile(item: CatalogItem) {
  if (item.category === "sofa") {
    if (item.depthCm >= 145 || item.widthCm >= 250) return "/models/corner-sofa.glb";
    if (item.widthCm <= 115 && item.depthCm <= 100) return "/models/armchair.glb";
    return "/models/sofa.glb";
  }
  if (item.category === "table") {
    const span = Math.max(item.widthCm, item.depthCm);
    const low = item.heightCm == null || item.heightCm <= 62;
    if (low && span <= 150) return "/models/coffee-table.glb";
    if (span <= 55 && (item.heightCm == null || item.heightCm <= 75)) return "/models/nightstand.glb";
    return "/models/table.glb";
  }
  if (item.category === "chair") {
    const name = item.name.toLowerCase();
    if (name.includes("office") || name.includes("ажлын") || name.includes("markus")) {
      return "/models/office-chair.glb";
    }
    if (item.heightCm != null && item.heightCm >= 100) return "/models/office-chair.glb";
    return "/models/chair.glb";
  }
  if (item.category === "shelf") {
    return item.heightCm != null && item.heightCm >= 160 ? "/models/bookcase.glb" : "/models/shelf.glb";
  }
  if (item.category === "desk") return "/models/desk.glb";
  if (item.category === "bed") return "/models/bed.glb";
  if (item.category === "wardrobe") return "/models/wardrobe.glb";
  if (item.category === "tv") return "/models/tv.glb";
  if (item.category === "lamp") return "/models/lamp.glb";
  if (item.category === "plant") return "/models/plant.glb";
  if (item.category === "rug") return "/models/rug.glb";
  return null;
}

export function modelUrl(item: CatalogItem) {
  const file = modelFile(item);
  return file ? assetPath(file) : null;
}

export function fabricKind(item: CatalogItem): "linen" | "velvet" | "boucle" | "leather" | null {
  if (item.category !== "sofa" && item.category !== "chair" && item.category !== "bed") return null;
  const name = item.name.toLowerCase();
  if (name.includes("арьс") || name.includes("leather") || name.includes("кож")) return "leather";
  if (name.includes("хилэн") || name.includes("velvet") || name.includes("велюр")) return "velvet";
  if (name.includes("букле") || name.includes("boucle") || name.includes("bouclé")) return "boucle";
  if (item.category === "bed") return "linen";
  return "boucle";
}

export function woodKind(item: CatalogItem): "oak" | "walnut" | "ash" | null {
  if (!["table", "desk", "shelf", "wardrobe", "tv", "chair"].includes(item.category)) return null;
  const hex = item.tint.replace("#", "");
  const r = parseInt(hex.slice(0, 2), 16) || 0;
  const g = parseInt(hex.slice(2, 4), 16) || 0;
  const b = parseInt(hex.slice(4, 6), 16) || 0;
  const lum = (r + g + b) / 3;
  if (lum < 90) return "walnut";
  if (lum > 175) return "ash";
  return "oak";
}
