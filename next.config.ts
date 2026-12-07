import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

// Content Security Policy: the browser may only load code and data from SI itself.
// (Google profile pictures are the one outside image source.)
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'", // Next.js and the theme script use inline scripts
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://lh3.googleusercontent.com",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // Self-contained server bundle for Docker (the Dockerfile sets BUILD_STANDALONE=1).
  output: process.env.BUILD_STANDALONE ? "standalone" : undefined,
  // PGlite and pg are server-only packages; keep them out of the bundler.
  serverExternalPackages: ["@electric-sql/pglite", "pg", "unpdf", "mammoth"],
  // Database migrations are read from ./drizzle at runtime: make sure hosting platforms (Vercel) ship them.
  outputFileTracingIncludes: { "/**/*": ["./drizzle/**/*"] },
  poweredByHeader: false,
  devIndicators: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" },
          ...(isProd
            ? [
                { key: "Content-Security-Policy", value: csp },
                { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
              ]
            : []),
        ],
      },
    ];
  },
};

export default nextConfig;
