import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../utils/prismaClient.js", () => ({
  prisma: {
    job: { findUnique: vi.fn(), findMany: vi.fn() },
    $queryRaw: vi.fn(),
    $executeRaw: vi.fn(),
  },
}));

import { prisma } from "../utils/prismaClient.js";
import { env } from "../config/env.js";
import { setEmbeddingProviderForTest } from "./embeddingProvider.js";
import { computeSourceHash } from "./embeddingService.js";
import {
  isAllowlistedPlatformDoc,
  syncAllOpenJobDocuments,
  syncAllowlistedPlatformDoc,
  syncDocumentChunks,
  syncJobDocument,
} from "./ragIngestionService.js";

function mockFn<T extends (...args: never[]) => unknown>(fn: T) {
  return fn as unknown as ReturnType<typeof vi.fn>;
}

const VECTOR_768 = Array.from({ length: 768 }, (_, i) => Number((i * 0.001).toFixed(4)));
const JOB_ID = "11111111-1111-4111-8111-111111111111";
const RECRUITER_ID = "22222222-2222-4222-8222-222222222222";

describe("Phase 31.1 — ragIngestionService", () => {
  const orig = {
    AI_EMBEDDING_PROVIDER: env.AI_EMBEDDING_PROVIDER,
    AI_EMBEDDING_MODEL: env.AI_EMBEDDING_MODEL,
    AI_EMBEDDING_DIMENSIONS: env.AI_EMBEDDING_DIMENSIONS,
    AI_API_KEY: env.AI_API_KEY,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    env.AI_EMBEDDING_PROVIDER = "gemini";
    env.AI_EMBEDDING_MODEL = "gemini-embedding-001";
    env.AI_EMBEDDING_DIMENSIONS = 768;
    env.AI_API_KEY = "test-key";
    setEmbeddingProviderForTest(null);
  });

  afterEach(() => {
    setEmbeddingProviderForTest(null);
    env.AI_EMBEDDING_PROVIDER = orig.AI_EMBEDDING_PROVIDER;
    env.AI_EMBEDDING_MODEL = orig.AI_EMBEDDING_MODEL;
    env.AI_EMBEDDING_DIMENSIONS = orig.AI_EMBEDDING_DIMENSIONS;
    env.AI_API_KEY = orig.AI_API_KEY;
  });

  it("reuses unchanged chunks and embeddings via deterministic sourceHash", async () => {
    const embedSpy = vi.fn();
    setEmbeddingProviderForTest({
      model: "gemini-embedding-001",
      dimensions: 768,
      embedText: embedSpy,
    });

    const content = "Build scalable backend APIs with TypeScript.";
    const expectedHash = computeSourceHash(`Backend Engineer\n${content}`);

    mockFn(prisma.$queryRaw).mockResolvedValueOnce([
      {
        chunkIndex: 0,
        sourceHash: expectedHash,
        model: "gemini-embedding-001",
        dimensions: 768,
      },
    ]);
    mockFn(prisma.$executeRaw).mockResolvedValue(0);

    const res = await syncDocumentChunks({
      sourceType: "JOB",
      sourceId: JOB_ID,
      ownerUserId: RECRUITER_ID,
      title: "Backend Engineer",
      text: content,
    });

    expect(res.status).toBe("cached");
    expect(res.reusedChunks).toBe(1);
    expect(res.embeddedChunks).toBe(0);
    expect(embedSpy).not.toHaveBeenCalled();
  });

  it("updates changed chunks, supports duplicate ingestion, and cleans up obsolete trailing chunks", async () => {
    const embedSpy = vi.fn().mockResolvedValue({
      vector: VECTOR_768,
      model: "gemini-embedding-001",
      dimensions: 768,
    });
    setEmbeddingProviderForTest({
      model: "gemini-embedding-001",
      dimensions: 768,
      embedText: embedSpy,
    });

    // Previously had 2 chunks, now reduced to 1 changed chunk -> chunkIndex 1 must be deleted
    mockFn(prisma.$queryRaw).mockResolvedValueOnce([
      { chunkIndex: 0, sourceHash: "old-hash", model: "gemini-embedding-001", dimensions: 768 },
      { chunkIndex: 1, sourceHash: "obsolete-hash", model: "gemini-embedding-001", dimensions: 768 },
    ]);
    mockFn(prisma.$executeRaw)
      .mockResolvedValueOnce(1) // upsert chunk 0
      .mockResolvedValueOnce(1); // delete chunkIndex >= 1

    const res = await syncDocumentChunks({
      sourceType: "JOB",
      sourceId: JOB_ID,
      ownerUserId: RECRUITER_ID,
      title: "Backend Engineer",
      text: "Updated concise job description.",
    });

    expect(res.status).toBe("synced");
    expect(res.embeddedChunks).toBe(1);
    expect(res.removedObsoleteChunks).toBe(1);
    expect(embedSpy).toHaveBeenCalledTimes(1);
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(2);
  });

  it("preserves previously valid chunks when embedding provider fails or returns invalid dimensions", async () => {
    setEmbeddingProviderForTest({
      model: "gemini-embedding-001",
      dimensions: 768,
      embedText: vi.fn().mockResolvedValue({
        vector: [0.1, 0.2], // invalid dimension count (not 768)
        model: "gemini-embedding-001",
        dimensions: 2,
      }),
    });

    mockFn(prisma.$queryRaw).mockResolvedValueOnce([
      { chunkIndex: 0, sourceHash: "valid-old-hash", model: "gemini-embedding-001", dimensions: 768 },
    ]);

    const res = await syncDocumentChunks({
      sourceType: "JOB",
      sourceId: JOB_ID,
      ownerUserId: RECRUITER_ID,
      title: "Backend Engineer",
      text: "New text that fails embedding validation",
    });

    expect(res.status).toBe("failed_preserved");
    expect(res.reason).toContain("768-dimensional");
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it("ingests OPEN jobs with recruiter ownership metadata and removes closed/deleted job chunks", async () => {
    const embedSpy = vi.fn().mockResolvedValue({
      vector: VECTOR_768,
      model: "gemini-embedding-001",
      dimensions: 768,
    });
    setEmbeddingProviderForTest({
      model: "gemini-embedding-001",
      dimensions: 768,
      embedText: embedSpy,
    });

    // 1. OPEN job
    mockFn(prisma.job.findUnique).mockResolvedValueOnce({
      id: JOB_ID,
      title: "Full Stack Developer",
      description: "Develop React and Node.js applications.",
      location: "Remote",
      employmentType: "FULL_TIME",
      experienceMin: 0,
      experienceMax: 2,
      status: "OPEN",
      companyId: "comp-1",
      recruiterId: RECRUITER_ID,
      company: { id: "comp-1", name: "Oasis", location: "Remote" },
      skills: [{ isRequired: true, skill: { name: "TypeScript" } }],
    });
    mockFn(prisma.$queryRaw).mockResolvedValueOnce([]);
    mockFn(prisma.$executeRaw)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0);

    const openRes = await syncJobDocument(JOB_ID);
    expect(openRes.status).toBe("synced");
    expect(openRes.embeddedChunks).toBe(1);

    // 2. CLOSED job -> removes stale chunks
    mockFn(prisma.job.findUnique).mockResolvedValueOnce({
      id: JOB_ID,
      status: "CLOSED",
      company: { id: "comp-1", name: "Oasis", location: "Remote" },
      skills: [],
    });
    mockFn(prisma.$executeRaw).mockResolvedValueOnce(1);

    const closedRes = await syncJobDocument(JOB_ID);
    expect(closedRes.status).toBe("removed_ineligible");
    expect(closedRes.removedObsoleteChunks).toBe(1);

    // 3. syncAllOpenJobDocuments purges stale jobs
    mockFn(prisma.job.findMany).mockResolvedValueOnce([]);
    mockFn(prisma.$executeRaw).mockResolvedValueOnce(2);
    const bulkRes = await syncAllOpenJobDocuments();
    expect(bulkRes.purgedStaleJobs).toBe(2);
  });

  it("enforces strict platform documentation allowlist and blocks non-allowlisted paths", async () => {
    expect(isAllowlistedPlatformDoc("platform-policies")).toBe(true);
    expect(isAllowlistedPlatformDoc("platform-readme")).toBe(true);
    expect(isAllowlistedPlatformDoc(".env")).toBe(false);
    expect(isAllowlistedPlatformDoc("../backend/.env")).toBe(false);

    await expect(syncAllowlistedPlatformDoc(".env")).rejects.toMatchObject({
      statusCode: 400,
      code: "VALIDATION_ERROR",
    });

    setEmbeddingProviderForTest({
      model: "gemini-embedding-001",
      dimensions: 768,
      embedText: vi.fn().mockResolvedValue({
        vector: VECTOR_768,
        model: "gemini-embedding-001",
        dimensions: 768,
      }),
    });
    mockFn(prisma.$queryRaw).mockResolvedValueOnce([]);
    mockFn(prisma.$executeRaw)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0);

    const policyRes = await syncAllowlistedPlatformDoc("platform-policies");
    expect(policyRes.status).toBe("synced");
    expect(policyRes.sourceType).toBe("PLATFORM_DOC");
  });
});
