import type { NextConfig } from "next";

const isGhPages = process.env.GITHUB_PAGES === "true";
const basePath = isGhPages ? (process.env.GITHUB_PAGES_BASE_PATH ?? "/Waltz") : "";

const nextConfig: NextConfig = {
  ...(isGhPages
    ? {
        output: "export",
        ...(basePath ? { basePath } : {}),
        images: { unoptimized: true },
        typescript: { tsconfigPath: "tsconfig.gh-pages.json" },
      }
    : {}),
  env: {
    NEXT_PUBLIC_STATIC_MODE: isGhPages ? "1" : "",
    NEXT_PUBLIC_BASE_PATH: basePath,
  },
  serverExternalPackages: ["better-sqlite3"],
  experimental: {
    turbopackPluginRuntimeStrategy: "workerThreads",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
