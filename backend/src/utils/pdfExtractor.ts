import { Readable } from "stream";
import { extractText } from "unpdf";
import { NotFoundError, ValidationError } from "../types/index.js";
import { getResumeFileStream } from "./fileStorage.js";

const MAX_PDF_BYTES = 5 * 1024 * 1024; // 5MB
const MAX_EXTRACTED_CHARS = 25_000;
const MIN_SELECTABLE_CHARS = 30;

async function readStreamWithLimit(
  stream: Readable,
  maxBytes: number
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      stream.destroy();
      throw new ValidationError("Resume PDF exceeds maximum 5MB processing limit");
    }
    chunks.push(buf);
  }

  return Buffer.concat(chunks);
}

/**
 * Extract selectable text from a PDF buffer.
 * Rejects non-PDF files and scanned/image-only PDFs gracefully.
 */
export async function extractTextFromPdfBuffer(buffer: Buffer): Promise<string> {
  if (buffer.length < 5 || buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new ValidationError("Invalid or corrupted PDF file");
  }

  let rawText = "";
  try {
    const result = await extractText(new Uint8Array(buffer), {
      mergePages: true,
    });
    rawText = Array.isArray(result.text)
      ? result.text.join("\n")
      : result.text ?? "";
  } catch {
    throw new ValidationError("Unable to read PDF content. The file may be corrupted or encrypted.");
  }

  const normalized = rawText
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const nonWhitespaceCount = normalized.replace(/\s/g, "").length;
  if (nonWhitespaceCount < MIN_SELECTABLE_CHARS) {
    throw new ValidationError(
      "This PDF appears to be scanned or image-only and contains no selectable text."
    );
  }

  return normalized.slice(0, MAX_EXTRACTED_CHARS);
}

/**
 * Load a private resume from the configured StorageProvider (local or S3/R2)
 * and extract its text safely without exposing the file publicly.
 */
export async function extractResumeTextFromStorage(
  fileUrl: string
): Promise<string> {
  const file = await getResumeFileStream(fileUrl);
  if (!file) {
    throw new NotFoundError("Resume file not found");
  }

  const buffer = await readStreamWithLimit(file.stream, MAX_PDF_BYTES);
  return extractTextFromPdfBuffer(buffer);
}
