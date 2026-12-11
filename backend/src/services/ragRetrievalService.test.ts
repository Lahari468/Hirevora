import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../utils/prismaClient.js", () => ({
  prisma: {
    job: { findUnique: vi.fn() },
    $queryRaw: vi.fn(),
  },
}));

import { prisma } from "../utils/prismaClient.js";
import { setEmbeddingProviderForTest } from "./embeddingProvider.js";
import { retrieveAuthorizedRagChunks } from "./ragRetrievalService.js";

function mockFn<T extends (...args: never[]) => unknown>(fn: T) {
  return fn as unknown as ReturnType<typeof vi.fn>;
}

const VECTOR_768 = Array.from({ length: 768 }, (_, i) => Number((i * 0.001).toFixed(4)));
const CAND_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const REC_A = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const REC_B = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ADMIN_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const JOB_ID = "11111111-1111-4111-8111-111111111111";

function getSqlText(callArgs: unknown[]): string {
  const strings = callArgs[0] as TemplateStringsArray;
  return strings.join(" ");
}

describe("Phase 31.2A — ragRetrievalService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setEmbeddingProviderForTest({
      model: "gemini-embedding-001",
      dimensions: 768,
      embedText: vi.fn().mockResolvedValue({
        vector: VECTOR_768,
        model: "gemini-embedding-001",
        dimensions: 768,
      }),
    });
  });

  afterEach(() => {
    setEmbeddingProviderForTest(null);
  });

  it("enforces OPEN job status and CANDIDATE platform-doc visibility in SQL before vector ranking", async () => {
    mockFn(prisma.$queryRaw).mockResolvedValueOnce([
      {
        id: "chunk-1",
        sourceType: "JOB",
        sourceId: JOB_ID,
        chunkIndex: 0,
        title: "Full Stack Developer",
        content: "React and Node.js role",
        metadata: { jobId: JOB_ID },
        similarity: 0.82,
      },
    ]);

    const res = await retrieveAuthorizedRagChunks({
      userId: CAND_ID,
      role: "CANDIDATE",
      query: "React TypeScript role",
      topK: 4,
      minSimilarity: 0.5,
    });

    expect(res).toHaveLength(1);
    expect(res[0].chunkId).toBe("chunk-1");
    expect(res[0].similarity).toBe(0.82);

    const sql = getSqlText(mockFn(prisma.$queryRaw).mock.calls[0]);
    expect(sql).toContain("j.\"status\" = 'OPEN'");
    expect(sql).toContain("'CANDIDATE'");
    expect(sql).toContain("ORDER BY c.\"embedding\" <=> ");
    // Authorization WHERE appears before ORDER BY
    expect(sql.indexOf("j.\"status\" = 'OPEN'")).toBeLessThan(
      sql.indexOf("ORDER BY")
    );
  });

  it("rejects CLOSED or DRAFT contextual job IDs for candidates before calling embedding provider", async () => {
    const embedSpy = vi.fn();
    setEmbeddingProviderForTest({
      model: "gemini-embedding-001",
      dimensions: 768,
      embedText: embedSpy,
    });

    mockFn(prisma.job.findUnique).mockResolvedValueOnce({
      id: JOB_ID,
      status: "CLOSED",
      recruiterId: REC_A,
    });

    await expect(
      retrieveAuthorizedRagChunks({
        userId: CAND_ID,
        role: "CANDIDATE",
        query: "Explain this job",
        contextJobId: JOB_ID,
      })
    ).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });

    expect(embedSpy).not.toHaveBeenCalled();
  });

  it("blocks Recruiter B from retrieving Recruiter A's job chunks and scopes recruiter SQL to owner", async () => {
    mockFn(prisma.job.findUnique).mockResolvedValueOnce({
      id: JOB_ID,
      status: "OPEN",
      recruiterId: REC_A,
    });

    await expect(
      retrieveAuthorizedRagChunks({
        userId: REC_B,
        role: "RECRUITER",
        query: "Summarize this job",
        contextJobId: JOB_ID,
      })
    ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });

    mockFn(prisma.$queryRaw).mockResolvedValueOnce([]);
    await retrieveAuthorizedRagChunks({
      userId: REC_A,
      role: "RECRUITER",
      query: "Summarize my jobs",
    });

    const sql = getSqlText(mockFn(prisma.$queryRaw).mock.calls[0]);
    expect(sql).toContain("j.\"recruiterId\" =");
    expect(sql).toContain("'RECRUITER'");
  });

  it("restricts ADMIN retrieval to PLATFORM_DOC only and rejects contextual jobId", async () => {
    await expect(
      retrieveAuthorizedRagChunks({
        userId: ADMIN_ID,
        role: "ADMIN",
        query: "Show job details",
        contextJobId: JOB_ID,
      })
    ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });

    mockFn(prisma.$queryRaw).mockResolvedValueOnce([]);
    await retrieveAuthorizedRagChunks({
      userId: ADMIN_ID,
      role: "ADMIN",
      query: "What are Hirevora RBAC policies?",
    });

    const sql = getSqlText(mockFn(prisma.$queryRaw).mock.calls[0]);
    expect(sql).toContain("c.\"sourceType\" = 'PLATFORM_DOC'");
    expect(sql).toContain("'ADMIN'");
    expect(sql).not.toContain("FROM \"Job\"");
  });

  it("enforces similarity threshold, topK limit, and rejects invalid embedding dimensions", async () => {
    mockFn(prisma.$queryRaw).mockResolvedValueOnce([
      { id: "c1", sourceType: "JOB", sourceId: JOB_ID, chunkIndex: 0, title: "J1", content: "A", metadata: {}, similarity: 0.9 },
      { id: "c2", sourceType: "JOB", sourceId: JOB_ID, chunkIndex: 1, title: "J1", content: "B", metadata: {}, similarity: 0.7 },
      { id: "c3", sourceType: "JOB", sourceId: JOB_ID, chunkIndex: 2, title: "J1", content: "C", metadata: {}, similarity: 0.2 },
    ]);

    const res = await retrieveAuthorizedRagChunks({
      userId: CAND_ID,
      role: "CANDIDATE",
      query: "Backend engineer",
      topK: 1,
      minSimilarity: 0.5,
    });
    expect(res).toHaveLength(1);
    expect(res[0].chunkId).toBe("c1");

    // Invalid dimension vector from provider
    setEmbeddingProviderForTest({
      model: "gemini-embedding-001",
      dimensions: 768,
      embedText: vi.fn().mockResolvedValue({
        vector: [0.1, 0.2, 0.3],
        model: "gemini-embedding-001",
        dimensions: 3,
      }),
    });

    await expect(
      retrieveAuthorizedRagChunks({
        userId: CAND_ID,
        role: "CANDIDATE",
        query: "Backend engineer",
      })
    ).rejects.toMatchObject({ statusCode: 502, code: "AI_INVALID_RESPONSE" });
  });
});
