import { NextResponse } from "next/server";
import { API_MODELS, CORS, preflight } from "@/lib/openai-compat";

export const runtime = "nodejs";

/** GET /api/v1/models — lists SI's models (OpenAI-compatible). */
export async function GET() {
  return NextResponse.json({
    object: "list",
    data: Object.entries(API_MODELS).map(([id, m]) => ({ id, object: "model", created: 1764000000, owned_by: "si", description: m.description })),
  }, { headers: CORS });
}
export const OPTIONS = preflight;
