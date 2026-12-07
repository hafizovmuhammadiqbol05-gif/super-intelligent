import type { MetadataRoute } from "next";

/** Makes SI installable as an app on Android, iPhone, Windows, Mac and ChromeOS. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SI — Super Intelligent",
    short_name: "SI",
    description: "Your super intelligent AI assistant. Ask anything, in any language.",
    id: "/",
    start_url: "/?source=app",
    scope: "/",
    display: "standalone",
    display_override: ["window-controls-overlay", "standalone"],
    orientation: "any",
    background_color: "#0b0d12",
    theme_color: "#0b0d12",
    categories: ["productivity", "education", "utilities"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/logo.svg", sizes: "any", type: "image/svg+xml" },
    ],
    shortcuts: [
      { name: "New chat", url: "/?source=shortcut", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
