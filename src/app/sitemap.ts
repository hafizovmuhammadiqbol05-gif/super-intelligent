import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.APP_URL || "http://localhost:3002";
  return ["", "/terms", "/privacy", "/refunds"].map((p) => ({
    url: `${base}${p}`,
    changeFrequency: p ? "yearly" : "weekly",
    priority: p ? 0.3 : 1,
  }));
}
