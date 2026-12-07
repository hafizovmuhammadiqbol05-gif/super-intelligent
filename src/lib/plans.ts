/**
 * SI subscription plans — the single place to change prices and limits.
 * Shared by the server (enforcement) and the browser (pricing screen).
 */
export type PlanId = "guest" | "free" | "plus" | "team" | "pro";

export type Plan = {
  id: PlanId;
  name: string;
  priceUsd: number;        // per month; 0 = free
  priceYearlyUsd: number;  // per year (about 2 months free)
  fastPerDay: number;      // ⚡ Fast messages per day
  thinkPerDay: number;     // 🧠 Deep Think messages per day
  maxHistory: number;      // messages of context the AI sees
  maxInputChars: number;   // longest single message
  maxFileChars: number;    // text SI reads from each attached file (longer files are cut)
  visionPerDay: number;    // 📷 photos analyzed per day
  imagesPerDay: number;    // 🎨 images created per day
  searchPerDay: number;    // 🌐 web searches per day
};

export type UsageMode = "fast" | "think" | "vision" | "image" | "search";

/** Files per message and upload size are the same for everyone. */
export const MAX_FILES_PER_MESSAGE = 5;
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

export const PLANS: Record<PlanId, Plan> = {
  guest: { id: "guest", name: "Guest", priceUsd: 0, priceYearlyUsd: 0, fastPerDay: 15, thinkPerDay: 3, maxHistory: 20, maxInputChars: 8_000, maxFileChars: 15_000, visionPerDay: 3, imagesPerDay: 0, searchPerDay: 3 },
  free: { id: "free", name: "Free", priceUsd: 0, priceYearlyUsd: 0, fastPerDay: 40, thinkPerDay: 8, maxHistory: 30, maxInputChars: 16_000, maxFileChars: 40_000, visionPerDay: 10, imagesPerDay: 3, searchPerDay: 10 },
  plus: { id: "plus", name: "Plus", priceUsd: 8, priceYearlyUsd: 80, fastPerDay: 400, thinkPerDay: 60, maxHistory: 60, maxInputChars: 32_000, maxFileChars: 150_000, visionPerDay: 100, imagesPerDay: 30, searchPerDay: 100 },
  // Team: price is PER SEAT. Every member of a paid workspace gets these limits.
  team: { id: "team", name: "Team", priceUsd: 15, priceYearlyUsd: 150, fastPerDay: 1_000, thinkPerDay: 150, maxHistory: 80, maxInputChars: 32_000, maxFileChars: 200_000, visionPerDay: 200, imagesPerDay: 50, searchPerDay: 200 },
  pro: { id: "pro", name: "Pro", priceUsd: 20, priceYearlyUsd: 200, fastPerDay: 2_000, thinkPerDay: 300, maxHistory: 100, maxInputChars: 32_000, maxFileChars: 300_000, visionPerDay: 300, imagesPerDay: 100, searchPerDay: 300 },
};

/** Plans a user can hold (guest is automatic for people without an account). */
export const PAID_PLANS: PlanId[] = ["plus", "team", "pro"];
export const ACCOUNT_PLANS: PlanId[] = ["free", "plus", "team", "pro"];
/** Higher number = more generous plan. Used when someone has both a personal and a team plan. */
export const PLAN_RANK: Record<string, number> = { guest: -1, free: 0, plus: 1, team: 2, pro: 3 };
export const MAX_SEATS = 500;

export function planFor(user: { isAnonymous: boolean; plan: string } | null): Plan {
  if (!user || user.isAnonymous) return PLANS.guest;
  return PLANS[user.plan as PlanId] ?? PLANS.free;
}

export const limitFor = (plan: Plan, mode: UsageMode) =>
  mode === "think" ? plan.thinkPerDay : mode === "vision" ? plan.visionPerDay : mode === "image" ? plan.imagesPerDay
    : mode === "search" ? plan.searchPerDay : plan.fastPerDay;

/** Image files SI can look at (photos, screenshots). */
export const IMAGE_MIME = ["image/png", "image/jpeg", "image/webp", "image/gif"];
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
