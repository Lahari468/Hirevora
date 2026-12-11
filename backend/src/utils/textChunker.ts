export interface ChunkOptions {
  maxChars?: number;
  overlapChars?: number;
}

const DEFAULT_MAX_CHARS = 1400;
const DEFAULT_OVERLAP_CHARS = 200;

/**
 * Deterministically splits document text into overlapping chunks,
 * preferring paragraph/line/word boundaries when available.
 */
export function chunkText(text: string, options: ChunkOptions = {}): string[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const maxChars = Math.max(100, options.maxChars ?? DEFAULT_MAX_CHARS);
  const overlapChars = Math.min(
    Math.max(0, options.overlapChars ?? DEFAULT_OVERLAP_CHARS),
    Math.floor(maxChars / 2)
  );

  if (normalized.length <= maxChars) {
    return [normalized];
  }

  const chunks: string[] = [];
  let start = 0;

  while (start < normalized.length) {
    let end = Math.min(start + maxChars, normalized.length);

    if (end < normalized.length) {
      const slice = normalized.slice(start, end);
      const minBreak = Math.floor(maxChars * 0.5);
      const paragraphBreak = slice.lastIndexOf("\n\n");
      const lineBreak = slice.lastIndexOf("\n");
      const spaceBreak = slice.lastIndexOf(" ");

      if (paragraphBreak >= minBreak) {
        end = start + paragraphBreak;
      } else if (lineBreak >= minBreak) {
        end = start + lineBreak;
      } else if (spaceBreak >= minBreak) {
        end = start + spaceBreak;
      }
    }

    const chunk = normalized.slice(start, end).trim();
    if (chunk) {
      chunks.push(chunk);
    }

    if (end >= normalized.length) {
      break;
    }

    const nextStart = Math.max(start + 1, end - overlapChars);
    start = nextStart;
  }

  return chunks;
}
