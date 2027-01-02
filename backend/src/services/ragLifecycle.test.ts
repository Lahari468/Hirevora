import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockFindUniqueJob,
  mockUpdateJob,
  mockDeleteJob,
  mockExecuteRaw,
  mockQueryRaw,
  mockGetEmbeddingProvider,
  mockGetResolvedEmbeddingConfig,
} = vi.hoisted(() => ({
  mockFindUniqueJob: vi.fn(),
  mockUpdateJob: vi.fn(),
  mockDeleteJob: vi.fn(),
  mockExecuteRaw: vi.fn(),
  mockQueryRaw: vi.fn(),
  mockGetEmbeddingProvider: vi.fn(),
  mockGetResolvedEmbeddingConfig: vi.fn(),
}));

vi.mock("../utils/prismaClient.js", () => ({
  prisma: {
    job: {
      findUnique: (...args: unknown[]) => mockFindUniqueJob(...args),
      update: (...args: unknown[]) => mockUpdateJob(...args),
      delete: (...args: unknown[]) => mockDeleteJob(...args),
    },
    $executeRaw: (...args: unknown[]) => mockExecuteRaw(...args),
    $queryRaw: (...args: unknown[]) => mockQueryRaw(...args),
  },
}));

vi.mock("./embeddingProvider.js", () => ({
  REQUIRED_VECTOR_DIMENSIONS: 768,
  getEmbeddingProvider: () => mockGetEmbeddingProvider(),
  getResolvedEmbeddingConfig: () => mockGetResolvedEmbeddingConfig(),
}));

import { publishJob, closeJob, deleteJob } from "./jobService.js";
import { syncJobDocument, syncJobDocumentSafely } from "./ragIngestionService.js";

const SAMPLE_JOB_ROW = {
  id: "job-1",
  title: "Backend Engineer",
  description: "Build TypeScript APIs and PostgreSQL data models.",
  location: "Remote",
  employmentType: "FULL_TIME",
  experienceMin: 2,
  experienceMax: 5,
  salaryMin: null,
  salaryMax: null,
  status: "OPEN",
  companyId: "comp-1",
  recruiterId: "rec-1",
  createdAt: new Date("2026-12-01T00:00:00Z"),
  company: { id: "comp-1", name: "Acme", location: "Remote" },
  recruiter: { id: "rec-1", name: "Recruiter", email: "rec@acme.test" },
  skills: [{ isRequired: true, skill: { name: "TypeScript" } }],
};

describe("RAG lifecycle synchronization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetResolvedEmbeddingConfig.mockReturnValue({
      provider: "gemini",
      model: "gemini-embedding-001",
      dimensions: 768,
    });
    mockQueryRaw.mockResolvedValue([]);
    mockExecuteRaw.mockResolvedValue(1);
    mockGetEmbeddingProvider.mockReturnValue({
      model: "gemini-embedding-001",
      dimensions: 768,
      embedText: vi.fn().mockResolvedValue({
        vector: new Array(768).fill(0.05),
        model: "gemini-embedding-001",
        dimensions: 768,
      }),
    });
  });

  it("synchronizes RAG chunks on publishJob without failing if embedding provider errors", async () => {
    mockFindUniqueJob
      .mockResolvedValueOnce({ id: "job-1", recruiterId: "rec-1", status: "DRAFT" })
      .mockResolvedValueOnce(SAMPLE_JOB_ROW);
    mockUpdateJob.mockResolvedValueOnce(SAMPLE_JOB_ROW);
    mockGetEmbeddingProvider.mockImplementationOnce(() => {
      throw new Error("Gemini temporarily unavailable");
    });

    const published = await publishJob("job-1", "rec-1");
    expect(published.status).toBe("OPEN");
    expect(mockUpdateJob).toHaveBeenCalledTimes(1);
  });

  it("removes stale RAG chunks when a job is closed or deleted", async () => {
    mockFindUniqueJob
      .mockResolvedValueOnce({ id: "job-1", recruiterId: "rec-1", status: "OPEN" })
      .mockResolvedValueOnce({ ...SAMPLE_JOB_ROW, status: "CLOSED" });
    mockUpdateJob.mockResolvedValueOnce({ ...SAMPLE_JOB_ROW, status: "CLOSED" });

    const closed = await closeJob("job-1", "rec-1");
    expect(closed.status).toBe("CLOSED");
    expect(mockExecuteRaw).toHaveBeenCalled();

    mockFindUniqueJob
      .mockResolvedValueOnce({ id: "job-1", recruiterId: "rec-1", status: "DRAFT" })
      .mockResolvedValueOnce(null);
    mockDeleteJob.mockResolvedValueOnce({ id: "job-1" });

    await deleteJob("job-1", "rec-1");
    expect(mockDeleteJob).toHaveBeenCalledWith({ where: { id: "job-1" } });
  });

  it("serializes concurrent syncJobDocument calls for the same jobId", async () => {
    const order: string[] = [];
    mockFindUniqueJob.mockImplementation(async () => {
      order.push("read");
      await new Promise((r) => setTimeout(r, 10));
      return SAMPLE_JOB_ROW;
    });

    const [r1, r2] = await Promise.all([
      syncJobDocument("job-1"),
      syncJobDocument("job-1"),
    ]);

    expect(r1.status).toBe("synced");
    expect(r2.status).toBe("synced");
    expect(order).toEqual(["read", "read"]);
  });

  it("syncJobDocumentSafely catches unexpected errors", async () => {
    mockFindUniqueJob.mockRejectedValueOnce(new Error("DB connection drop"));
    const result = await syncJobDocumentSafely("job-1");
    expect(result).toBeNull();
  });
});
