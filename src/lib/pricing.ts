import "server-only";

/**
 * What each AI model costs YOU, in US dollars per 1 million tokens.
 * Prices change — check https://api-docs.deepseek.com/quick_start/pricing and update these.
 * (Figures from late-2026 public price trackers. Cached input is a conservative estimate.)
 */
export const MODEL_PRICES: Record<string, { input: number; cachedInput: number; output: number }> = {
  "deepseek-chat": { input: 0.30, cachedInput: 0.03, output: 1.20 },
  "deepseek-reasoner": { input: 1.32, cachedInput: 0.13, output: 3.96 },
  // Google Gemini — check https://ai.google.dev/gemini-api/docs/pricing
  "gemini-2.5-flash": { input: 0.30, cachedInput: 0.03, output: 2.50 },
  "gemini-2.5-flash-image": { input: 0.30, cachedInput: 0.03, output: 30.0 }, // ≈ $0.039 per 1024px image
};
const FALLBACK = { input: 1.5, cachedInput: 0.15, output: 4.5 }; // unknown model: assume expensive

/** Cost in micro-dollars (1 USD = 1,000,000). Integers avoid rounding errors when summing. */
export function costMicros(model: string, inputTokens: number, cachedTokens: number, outputTokens: number): number {
  const p = MODEL_PRICES[model] ?? FALLBACK;
  const uncached = Math.max(0, inputTokens - cachedTokens);
  return Math.round(uncached * p.input + cachedTokens * p.cachedInput + outputTokens * p.output);
}
