const MAX_BYTES = 4_500_000;

export type ParsedImage = { mime: "image/jpeg" | "image/png" | "image/webp"; bytes: Buffer };

export function parseDataUrl(value: unknown): ParsedImage | null {
  if (typeof value !== "string" || value.length > 6_500_000) return null;
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(value);
  if (!match) return null;
  const mime = match[1] as ParsedImage["mime"];
  const bytes = Buffer.from(match[2].replace(/\s/g, ""), "base64");
  if (bytes.length < 32 || bytes.length > MAX_BYTES) return null;
  if (mime === "image/jpeg" && !(bytes[0] === 0xff && bytes[1] === 0xd8)) return null;
  if (mime === "image/png" && !(bytes[0] === 0x89 && bytes[1] === 0x50)) return null;
  if (mime === "image/webp" && bytes.subarray(0, 4).toString("ascii") !== "RIFF") return null;
  return { mime, bytes };
}

export function dataUrlOf(image: ParsedImage) {
  return `data:${image.mime};base64,${image.bytes.toString("base64")}`;
}
