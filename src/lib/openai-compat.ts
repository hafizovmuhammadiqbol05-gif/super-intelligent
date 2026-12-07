import "server-only";
import { NextResponse } from "next/server";

/** Helpers for SI's OpenAI-compatible public API (/api/v1/*). */
export const API_MODELS = {
  "si-fast": { mode: "fast" as const, description: "Fast, everyday answers" },
  "si-think": { mode: "think" as const, description: "Deep reasoning for hard problems" },
};
export type ApiModel = keyof typeof API_MODELS;

// The API is called from servers and other websites with a Bearer key (no cookies), so open CORS is safe.
export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Max-Age": "86400",
};

/** Errors in the exact shape OpenAI SDKs expect, so client libraries show a clear message. */
export function apiError(status: number, message: string, code: string, extra: Record<string, unknown> = {}) {
  const type = status === 401 ? "authentication_error" : status === 429 ? "rate_limit_error" : status >= 500 ? "server_error" : "invalid_request_error";
  return NextResponse.json({ error: { message, type, code, ...extra } }, { status, headers: CORS });
}

export const preflight = () => new NextResponse(null, { status: 204, headers: CORS });
