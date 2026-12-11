import { describe, it, expect } from "vitest";
import { chunkText } from "./textChunker.js";

describe("Phase 31.1 — textChunker", () => {
  it("returns empty array for empty or whitespace-only text", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText("   \n\t  ")).toEqual([]);
  });

  it("returns single chunk when text is within maxChars", () => {
    const chunks = chunkText("Short job description.", { maxChars: 200, overlapChars: 40 });
    expect(chunks).toEqual(["Short job description."]);
  });

  it("splits long text into overlapping chunks without losing content", () => {
    const para1 = "A".repeat(120);
    const para2 = "B".repeat(120);
    const para3 = "C".repeat(120);
    const text = `${para1}\n\n${para2}\n\n${para3}`;

    const chunks = chunkText(text, { maxChars: 160, overlapChars: 30 });
    expect(chunks.length).toBeGreaterThanOrEqual(3);
    expect(chunks[0]).toContain("A");
    expect(chunks[chunks.length - 1]).toContain("C");
  });
});
