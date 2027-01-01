import catalog from "@/data/catalog.json";
import type { CatalogItem, StyleId } from "@/lib/types";

export const PRICE_COLLECTED_ON = catalog.priceCollectedOn;
export const CATALOG = catalog.items as CatalogItem[];

const byId = new Map(CATALOG.map((item) => [item.id, item]));

export function getItem(id: string) {
  return byId.get(id);
}

export function catalogTotal(ids: string[]) {
  return ids.reduce((sum, id) => sum + (byId.get(id)?.priceMnt ?? 0), 0);
}

export function styleScore(item: CatalogItem, style: StyleId) {
  return item.styles.includes(style) ? 2 : 0;
}

export function safeStoreUrl(url: string) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
