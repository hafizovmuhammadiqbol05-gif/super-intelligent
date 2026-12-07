import { NextRequest, NextResponse } from "next/server";
import { fail, limit, clientIp } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { getOrCreateUser } from "@/lib/session";
import { planFor, limitFor, MAX_UPLOAD_BYTES, MAX_IMAGE_BYTES, IMAGE_MIME } from "@/lib/plans";
import { extractText, FileError } from "@/lib/files";
import { describeImage, imagesConfigured, ImageAIError } from "@/lib/ai/gemini";
import { finalizeMessage, nextResetAt, refundMessage, reserveMessage } from "@/lib/usage";
import { env } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Upload one file. Returns its id, which the chat request then attaches to a message.
 * Only the extracted text is stored, cut to the user's plan limit.
 */
export async function POST(req: NextRequest) {
  const user = await getOrCreateUser();
  const limited = await limit([[`upload:${user.id}`, 30, 600_000], [`upload-ip:${clientIp(req)}`, 60, 600_000]]);
  if (limited) return limited;

  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_UPLOAD_BYTES + 100_000) return fail(413, "file_too_large");

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return fail(400, "bad_request");
  if (file.size > MAX_UPLOAD_BYTES) return fail(413, "file_too_large");
  if (file.size === 0) return fail(400, "file_empty");

  // ---- Photos: Gemini looks at the image and writes a full description + transcription ----
  if (IMAGE_MIME.includes(file.type)) {
    if (file.size > MAX_IMAGE_BYTES) return fail(413, "file_too_large");
    if (!imagesConfigured()) return fail(503, "images_not_configured");
    const eventId = await reserveMessage(user, "vision", env.GEMINI_VISION_MODEL);
    if (!eventId) return fail(429, "limit_reached", { mode: "vision", limit: limitFor(planFor(user), "vision"), plan: planFor(user).id, resetsAt: nextResetAt().toISOString() });
    const bytes = Buffer.from(await file.arrayBuffer());
    try {
      const seen = await describeImage(bytes, file.type);
      await finalizeMessage(eventId, seen.model, seen.usage);
      const db = await getDb();
      const [img] = await db.insert(schema.images).values({ userId: user.id, kind: "upload", mime: file.type, data: bytes }).returning({ id: schema.images.id });
      const [row] = await db.insert(schema.attachments).values({
        userId: user.id, name: file.name.slice(0, 200), mime: file.type, size: file.size,
        text: `[Image — description and all visible text]\n${seen.text}`, imageId: img.id,
      }).returning({ id: schema.attachments.id });
      return NextResponse.json({ id: row.id, name: file.name, size: file.size, imageId: img.id, truncated: false });
    } catch (e) {
      await refundMessage(eventId);
      if (e instanceof ImageAIError) return fail(e.code === "image_blocked" ? 422 : 502, e.code);
      console.error("[SI files] image analysis failed", e);
      return fail(502, "image_provider_error");
    }
  }

  let text: string;
  try {
    text = await extractText(file.name, file.type, Buffer.from(await file.arrayBuffer()));
  } catch (e) {
    if (e instanceof FileError) return fail(415, e.message);
    console.error("[SI files] extraction failed", e);
    return fail(422, "file_unreadable");
  }
  if (!text) return fail(400, "file_empty");

  const max = planFor(user).maxFileChars;
  const truncated = text.length > max;
  const db = await getDb();
  const [row] = await db.insert(schema.attachments).values({
    userId: user.id, name: file.name.slice(0, 200), mime: file.type || "application/octet-stream",
    size: file.size, text: truncated ? text.slice(0, max) : text, truncated,
  }).returning({ id: schema.attachments.id });

  return NextResponse.json({ id: row.id, name: file.name, size: file.size, chars: Math.min(text.length, max), truncated });
}
