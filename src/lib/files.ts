import "server-only";

/**
 * Turns an uploaded file into plain text the AI can read.
 * Supported: PDF, Word (.docx), and any text-based file (txt, md, csv, json, html, code…).
 */
import { TEXT_EXT as TEXT_LIST } from "./file-types";

const TEXT_EXT = new Set(TEXT_LIST);

export class FileError extends Error {}

const ext = (name: string) => name.toLowerCase().split(".").pop() ?? "";

export async function extractText(name: string, mime: string, buf: Buffer): Promise<string> {
  const e = ext(name);
  if (e === "pdf" || mime === "application/pdf") {
    const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const { text } = await pdfText(pdf, { mergePages: false });
    const pages = (Array.isArray(text) ? text : [text]).map((p, i) => `--- Page ${i + 1} ---\n${p.trim()}`);
    const joined = pages.join("\n\n").trim();
    if (joined.replace(/--- Page \d+ ---/g, "").trim().length < 20) throw new FileError("pdf_no_text"); // scanned image PDF
    return joined;
  }
  if (e === "docx") {
    const mammoth = await import("mammoth");
    const { value } = await mammoth.extractRawText({ buffer: buf });
    return value.trim();
  }
  if (TEXT_EXT.has(e) || mime.startsWith("text/")) {
    const text = buf.toString("utf8");
    if (text.includes("\u0000")) throw new FileError("unsupported_file"); // binary disguised as text
    return text.replace(/^﻿/, "").trim();
  }
  throw new FileError("unsupported_file");
}

/** How a file appears to the AI inside the user's message. */
export function fileBlock(name: string, text: string, truncated: boolean) {
  return `<file name="${name.replace(/"/g, "'")}">\n${text}\n${truncated ? "[… file was cut here because it is too long for your plan …]\n" : ""}</file>`;
}
