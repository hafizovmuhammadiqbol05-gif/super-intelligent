import "server-only";
import { inArray } from "drizzle-orm";
import { schema, type DB } from "@/lib/db";

/**
 * Photos users uploaded are linked to messages only through attachments, so deleting a chat
 * would leave them behind. Call this before deleting conversations. (Generated images are
 * deleted automatically with their message.)
 */
export async function deleteUploadedImages(db: DB, conversationIds: string[]) {
  if (!conversationIds.length) return;
  const { messages, attachments, images } = schema;
  const msgIds = (await db.select({ id: messages.id }).from(messages).where(inArray(messages.conversationId, conversationIds))).map((m) => m.id);
  if (!msgIds.length) return;
  const imgIds = (await db.select({ id: attachments.imageId }).from(attachments).where(inArray(attachments.messageId, msgIds)))
    .map((a) => a.id).filter((x): x is string => !!x);
  if (imgIds.length) await db.delete(images).where(inArray(images.id, imgIds));
}
