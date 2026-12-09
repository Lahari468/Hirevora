import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("unpdf", () => ({
  extractText: vi.fn(),
}));

import { extractText } from "unpdf";
import { extractTextFromPdfBuffer } from "./pdfExtractor.js";
import { ValidationError } from "../types/index.js";

function mockFn<T extends (...args: never[]) => unknown>(fn: T) {
  return fn as unknown as ReturnType<typeof vi.fn>;
}

describe("pdfExtractor.extractTextFromPdfBuffer", () => {
  beforeEach(() => vi.clearAllMocks());

  it("rejects non-PDF or corrupted buffers missing %PDF- header", async () => {
    await expect(
      extractTextFromPdfBuffer(Buffer.from("not a pdf file"))
    ).rejects.toThrow(ValidationError);
  });

  it("rejects scanned / image-only PDFs with insufficient selectable text", async () => {
    mockFn(extractText).mockResolvedValueOnce({ totalPages: 1, text: "   \n  " });

    await expect(
      extractTextFromPdfBuffer(Buffer.from("%PDF-1.4\n%image-only"))
    ).rejects.toThrow("scanned or image-only");
  });

  it("extracts and normalizes selectable text from a valid PDF", async () => {
    mockFn(extractText).mockResolvedValueOnce({
      totalPages: 1,
      text: "Jane   Doe\nSenior   TypeScript & React Engineer with 5 years experience.",
    });

    const text = await extractTextFromPdfBuffer(Buffer.from("%PDF-1.4\n%valid"));
    expect(text).toContain("Jane Doe");
    expect(text).toContain("TypeScript & React Engineer");
  });
});
