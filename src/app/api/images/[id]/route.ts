import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { getUserId } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Serves an image to its owner only. ?download=1 saves it as a file. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const userId = await getUserId();
  if (!userId || !z.string().uuid().safeParse(id).success) return new NextResponse(null, { status: 404 });
  const db = await getDb();
  const [img] = await db.select({ mime: schema.images.mime, data: schema.images.data, kind: schema.images.kind })
    .from(schema.images).where(and(eq(schema.images.id, id), eq(schema.images.userId, userId))).limit(1);
  if (!img) return new NextResponse(null, { status: 404 });
  const ext = img.mime.split("/")[1]?.replace("jpeg", "jpg") ?? "png";
  return new NextResponse(new Uint8Array(img.data), {
    headers: {
      "Content-Type": img.mime,
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      ...(req.nextUrl.searchParams.get("download") && { "Content-Disposition": `attachment; filename="SI-${img.kind}-${id.slice(0, 8)}.${ext}"` }),
    },
  });
}
