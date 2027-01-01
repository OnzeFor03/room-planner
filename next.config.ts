import type { NextConfig } from "next";

const staticExport = process.env.STATIC_EXPORT === "1";
const basePath = staticExport ? "/room-planner" : "";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
  env: {
    NEXT_PUBLIC_STATIC_EXPORT: staticExport ? "1" : "",
    NEXT_PUBLIC_BASE_PATH: basePath,
  },
  ...(staticExport
    ? {
        output: "export" as const,
        basePath,
        assetPrefix: basePath,
        trailingSlash: true,
        images: { unoptimized: true },
      }
    : {}),
};

export default nextConfig;
