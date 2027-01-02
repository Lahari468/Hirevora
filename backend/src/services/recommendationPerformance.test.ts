import { describe, it, expect } from "vitest";
import { syncEmbeddingsBounded } from "./recommendationService.js";

describe("syncEmbeddingsBounded performance & safety", () => {
  it("caps concurrency and inline batch size, outperforming sequential execution", async () => {
    const items = Array.from({ length: 20 }, (_, i) => i);
    const delayMs = 25;

    let active = 0;
    let maxActive = 0;
    let executedInline = 0;

    const start = Date.now();
    await syncEmbeddingsBounded(
      items,
      async () => {
        active++;
        maxActive = Math.max(maxActive, active);
        await new Promise((r) => setTimeout(r, delayMs));
        executedInline++;
        active--;
      },
      { concurrency: 5, maxInline: 10, timeoutMs: 2000 }
    );
    const elapsedMs = Date.now() - start;

    expect(maxActive).toBeLessThanOrEqual(5);
    expect(executedInline).toBe(10);
    // 20 sequential * 25ms would be >= 500ms; 10 items at concurrency 5 takes ~50ms
    expect(elapsedMs).toBeLessThan(250);
  });

  it("enforces inline timeout budget without throwing when provider is slow", async () => {
    const items = [1, 2, 3];
    const start = Date.now();
    await expect(
      syncEmbeddingsBounded(
        items,
        async () => {
          await new Promise((r) => setTimeout(r, 300));
        },
        { concurrency: 2, maxInline: 3, timeoutMs: 40 }
      )
    ).resolves.toBeUndefined();
    expect(Date.now() - start).toBeLessThan(200);
  });

  it("swallows individual embedding failures without aborting remaining items", async () => {
    const succeeded: number[] = [];
    await syncEmbeddingsBounded(
      [1, 2, 3, 4],
      async (n) => {
        if (n === 2) throw new Error("429 rate limited");
        succeeded.push(n);
      },
      { concurrency: 2, maxInline: 4, timeoutMs: 1000 }
    );
    expect(succeeded.sort()).toEqual([1, 3, 4]);
  });
});
