import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const base = process.env.APP_URL || "http://localhost:3002";
  return {
    rules: [{ userAgent: "*", allow: ["/", "/terms", "/privacy", "/refunds"], disallow: ["/api/", "/admin", "/reset"] }],
    sitemap: `${base}/sitemap.xml`,
  };
}
