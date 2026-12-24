import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Waltz — PM Second Brain",
    short_name: "Waltz",
    description:
      "Local-first PM second brain for projects, meetings, decisions, stakeholders, and tasks.",
    start_url: "/",
    display: "standalone",
    background_color: "#0a0a0b",
    theme_color: "#d9381e",
    icons: [
      {
        src: "/favicon.ico",
        sizes: "any",
        type: "image/x-icon",
      },
    ],
  };
}
