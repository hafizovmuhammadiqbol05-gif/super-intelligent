import "server-only";
import { z } from "zod";

/** All server configuration, validated once at startup. */
const schema = z.object({
  DEEPSEEK_API_KEY: z.string().default(""),
  DEEPSEEK_BASE_URL: z.string().url().default("https://api.deepseek.com"),
  DEEPSEEK_MODEL_FAST: z.string().default("deepseek-chat"),
  DEEPSEEK_MODEL_THINK: z.string().default("deepseek-reasoner"),
  /** Postgres connection string. Empty = use the embedded local database (PGlite). */
  DATABASE_URL: z.string().default(""),
  /** Secret for signing session cookies. Must be set in production. */
  SESSION_SECRET: z.string().default("dev-only-insecure-secret-change-me"),
  RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(20),
  /** Shared rate limits across several servers (optional): https://upstash.com → Redis → REST API */
  UPSTASH_REDIS_REST_URL: z.string().default(""),
  UPSTASH_REDIS_REST_TOKEN: z.string().default(""),
  /** Max database connections per server (use Neon's *pooled* connection string at scale). */
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),
  /** Public address of the site, used in emails and Google sign-in redirects. */
  APP_URL: z.string().url().default("http://localhost:3002"),
  /** Google sign-in (optional). Create at https://console.cloud.google.com/apis/credentials */
  GOOGLE_CLIENT_ID: z.string().default(""),
  GOOGLE_CLIENT_SECRET: z.string().default(""),
  /** Email sending (optional in development). https://resend.com */
  RESEND_API_KEY: z.string().default(""),
  EMAIL_FROM: z.string().default("SI <onboarding@resend.dev>"),
  /** Comma-separated emails allowed into the admin dashboard (they must be verified). */
  ADMIN_EMAILS: z.string().default(""),
  /** Images (Google Gemini): photo understanding + image generation. https://aistudio.google.com/apikey */
  GEMINI_API_KEY: z.string().default(""),
  GEMINI_BASE_URL: z.string().url().default("https://generativelanguage.googleapis.com"),
  GEMINI_VISION_MODEL: z.string().default("gemini-2.5-flash"),
  GEMINI_IMAGE_MODEL: z.string().default("gemini-2.5-flash-image"),
  /** Web search (Tavily). https://app.tavily.com */
  TAVILY_API_KEY: z.string().default(""),
  TAVILY_BASE_URL: z.string().url().default("https://api.tavily.com"),
  /** Shown on legal pages and in emails. */
  LEGAL_NAME: z.string().default("SI"),
  CONTACT_EMAIL: z.string().default("support@example.com"),
  /** Payments via Lemon Squeezy (merchant of record). https://app.lemonsqueezy.com/settings/api */
  LEMONSQUEEZY_API_KEY: z.string().default(""),
  LEMONSQUEEZY_STORE_ID: z.string().default(""),
  LEMONSQUEEZY_WEBHOOK_SECRET: z.string().default(""),
  LEMONSQUEEZY_VARIANT_PLUS_MONTHLY: z.string().default(""),
  LEMONSQUEEZY_VARIANT_PLUS_YEARLY: z.string().default(""),
  LEMONSQUEEZY_VARIANT_PRO_MONTHLY: z.string().default(""),
  LEMONSQUEEZY_VARIANT_PRO_YEARLY: z.string().default(""),
  LEMONSQUEEZY_VARIANT_TEAM_MONTHLY: z.string().default(""), // price per seat; quantity = seats
  LEMONSQUEEZY_VARIANT_TEAM_YEARLY: z.string().default(""),
});

export const env = schema.parse(process.env);

/**
 * Public deployment = the site is served over HTTPS. Then a few settings are mandatory,
 * and the server refuses to start without them instead of running insecurely.
 */
export const isPublic = env.APP_URL.startsWith("https://");
if (isPublic && process.env.NEXT_PHASE !== "phase-production-build") {
  const problems: string[] = [];
  if (env.SESSION_SECRET.startsWith("dev-only") || env.SESSION_SECRET.length < 32) problems.push("SESSION_SECRET must be a random string of 32+ characters");
  if (!env.DATABASE_URL) problems.push("DATABASE_URL must point to a PostgreSQL database (the built-in local database is for development only)");
  if (!env.DEEPSEEK_API_KEY) problems.push("DEEPSEEK_API_KEY is missing");
  if (problems.length) throw new Error("[SI] Not safe to start in production:\n - " + problems.join("\n - "));
  if (!env.RESEND_API_KEY) console.warn("[SI] RESEND_API_KEY is not set: password-reset and confirmation emails will not be sent.");
} else if (process.env.NODE_ENV === "production" && env.SESSION_SECRET.startsWith("dev-only")) {
  console.warn("[SI] SESSION_SECRET is not set. Set a long random value before going public.");
}
