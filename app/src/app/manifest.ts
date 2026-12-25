import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  const basePath =
    process.env.GITHUB_PAGES === "true"
      ? (process.env.GITHUB_PAGES_BASE_PATH ?? "/Waltz")
      : "";

  return {
    name: "Waltz — PM Second Brain",
    short_name: "Waltz",
    description:
      "Local-first PM second brain for projects, meetings, decisions, stakeholders, and tasks.",
    start_url: basePath ? `${basePath}/` : "/",
    display: "standalone",
    background_color: "#0a0a0b",
    theme_color: "#d9381e",
    icons: [
      {
        src: `${basePath}/favicon.ico`,
        sizes: "any",
        type: "image/x-icon",
      },
    ],
  };
}
