import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../utils/prismaClient.js", () => ({
  prisma: {
    $queryRaw: vi.fn(),
    $executeRaw: vi.fn(),
  },
}));

import { prisma } from "../utils/prismaClient.js";
import { env } from "../config/env.js";
import {
  getEmbeddingProvider,
  setEmbeddingProviderForTest,
  setEmbeddingRetrySleepForTest,
} from "./embeddingProvider.js";
import {
  buildCandidateEmbeddingText,
  computeSourceHash,
  ensureCandidateEmbedding,
  ensureJobEmbedding,
} from "./embeddingService.js";

function mockFn<T extends (...args: never[]) => unknown>(fn: T) {
  return fn as unknown as ReturnType<typeof vi.fn>;
}

const VECTOR_768 = Array.from({ length: 768 }, (_, i) => Number((i * 0.001).toFixed(4)));

describe("Phase 30 — EmbeddingProvider & EmbeddingService", () => {
  const orig = {
    AI_PROVIDER: env.AI_PROVIDER,
    AI_API_KEY: env.AI_API_KEY,
    AI_EMBEDDING_PROVIDER: env.AI_EMBEDDING_PROVIDER,
    AI_EMBEDDING_MODEL: env.AI_EMBEDDING_MODEL,
    AI_EMBEDDING_DIMENSIONS: env.AI_EMBEDDING_DIMENSIONS,
    AI_BASE_URL: env.AI_BASE_URL,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    setEmbeddingRetrySleepForTest(() => Promise.resolve());
    setEmbeddingProviderForTest(null);
  });

  afterEach(() => {
    setEmbeddingRetrySleepForTest(null);
    setEmbeddingProviderForTest(null);
    env.AI_PROVIDER = orig.AI_PROVIDER;
    env.AI_API_KEY = orig.AI_API_KEY;
    env.AI_EMBEDDING_PROVIDER = orig.AI_EMBEDDING_PROVIDER;
    env.AI_EMBEDDING_MODEL = orig.AI_EMBEDDING_MODEL;
    env.AI_EMBEDDING_DIMENSIONS = orig.AI_EMBEDDING_DIMENSIONS;
    env.AI_BASE_URL = orig.AI_BASE_URL;
    vi.unstubAllGlobals();
  });

  it("calls Gemini embedContent with gemini-embedding-001, 768 dimensions, and x-goog-api-key", async () => {
    env.AI_EMBEDDING_PROVIDER = "gemini";
    env.AI_EMBEDDING_MODEL = "gemini-embedding-001";
    env.AI_EMBEDDING_DIMENSIONS = 768;
    env.AI_API_KEY = "secret-embed-key";
    env.AI_BASE_URL = "";

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ embedding: { values: VECTOR_768 } }), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);

    const res = await getEmbeddingProvider().embedText("Backend TypeScript Engineer");
    expect(res.dimensions).toBe(768);
    expect(res.vector).toHaveLength(768);
    expect(res.model).toBe("gemini-embedding-001");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent"
    );
    expect(init.headers).toEqual({
      "Content-Type": "application/json",
      "x-goog-api-key": "secret-embed-key",
    });
    expect(JSON.parse(String(init.body))).toEqual({
      model: "models/gemini-embedding-001",
      content: { parts: [{ text: "Backend TypeScript Engineer" }] },
      outputDimensionality: 768,
    });
  });

  it("retries transient 503 on embedding request and rejects mismatched vector dimensions", async () => {
    env.AI_EMBEDDING_PROVIDER = "gemini";
    env.AI_EMBEDDING_MODEL = "gemini-embedding-001";
    env.AI_EMBEDDING_DIMENSIONS = 768;
    env.AI_API_KEY = "secret-embed-key";

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 503 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ embedding: { values: [0.1, 0.2] } }), { status: 200 })
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(getEmbeddingProvider().embedText("Hello")).rejects.toMatchObject({
      statusCode: 502,
      code: "AI_INVALID_RESPONSE",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("excludes contact PII and unconfirmed extracted skills from candidate embedding text", () => {
    const text = buildCandidateEmbeddingText({
      candidateId: "cand-1",
      headline: "Senior Backend Engineer",
      bio: "Builds distributed APIs",
      location: "Bengaluru",
      experienceYears: 4,
      education: "B.Tech CS",
      confirmedSkills: ["TypeScript", "PostgreSQL"],
      parsedResumeData: {
        contact: {
          fullName: "Alice Secret",
          email: "alice@private.com",
          phone: "+1-555-0199",
          location: "Bengaluru",
          linkedinUrl: null,
          githubUrl: null,
          portfolioUrl: null,
        },
        summary: "Experienced backend engineer",
        education: [],
        experience: [{ company: "Acme", role: "SWE", startDate: null, endDate: null, location: null, highlights: ["Scaled Node.js APIs"] }],
        projects: [],
        technicalSkills: ["UnconfirmedRustSkill"],
        toolsAndTechnologies: ["UnconfirmedKafkaSkill"],
        certifications: [],
      },
    });

    expect(text).toContain("Senior Backend Engineer");
    expect(text).toContain("Confirmed Skills: PostgreSQL, TypeScript");
    expect(text).not.toContain("alice@private.com");
    expect(text).not.toContain("+1-555-0199");
    expect(text).not.toContain("Alice Secret");
    expect(text).not.toContain("UnconfirmedRustSkill");
    expect(text).not.toContain("UnconfirmedKafkaSkill");
  });

  it("skips duplicate embedding calls when sourceHash and model match, and regenerates on change", async () => {
    env.AI_EMBEDDING_PROVIDER = "gemini";
    env.AI_EMBEDDING_MODEL = "gemini-embedding-001";
    env.AI_EMBEDDING_DIMENSIONS = 768;
    env.AI_API_KEY = "key";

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

    const source = {
      candidateId: "11111111-1111-4111-8111-111111111111",
      headline: "Backend Engineer",
      bio: null,
      location: "Remote",
      experienceYears: 3,
      education: null,
      confirmedSkills: ["TypeScript"],
      parsedResumeData: null,
    };
    const expectedHash = computeSourceHash(buildCandidateEmbeddingText(source));

    // 1. Cached match -> no embedText call
    mockFn(prisma.$queryRaw).mockResolvedValueOnce([
      { sourceHash: expectedHash, model: "gemini-embedding-001", dimensions: 768 },
    ]);
    const cached = await ensureCandidateEmbedding(source);
    expect(cached.status).toBe("cached");
    expect(embedSpy).not.toHaveBeenCalled();

    // 2. Changed skill -> different hash -> regenerates
    mockFn(prisma.$queryRaw).mockResolvedValueOnce([
      { sourceHash: expectedHash, model: "gemini-embedding-001", dimensions: 768 },
    ]);
    mockFn(prisma.$executeRaw).mockResolvedValueOnce(1);
    const regenerated = await ensureCandidateEmbedding({
      ...source,
      confirmedSkills: ["TypeScript", "PostgreSQL"],
    });
    expect(regenerated.status).toBe("ready");
    expect(embedSpy).toHaveBeenCalledTimes(1);
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it("degrades gracefully when embedding provider fails during job embedding sync", async () => {
    env.AI_EMBEDDING_PROVIDER = "gemini";
    env.AI_EMBEDDING_MODEL = "gemini-embedding-001";
    env.AI_EMBEDDING_DIMENSIONS = 768;
    env.AI_API_KEY = "key";

    setEmbeddingProviderForTest({
      model: "gemini-embedding-001",
      dimensions: 768,
      embedText: vi.fn().mockRejectedValue(new Error("503 unavailable")),
    });
    mockFn(prisma.$queryRaw).mockResolvedValueOnce([]);

    const result = await ensureJobEmbedding({
      jobId: "22222222-2222-4222-8222-222222222222",
      title: "Backend Engineer",
      description: "Build APIs",
      location: "Remote",
      employmentType: "FULL_TIME",
      experienceMin: 2,
      experienceMax: 5,
      requiredSkills: ["TypeScript"],
      preferredSkills: [],
    });

    expect(result.status).toBe("unavailable");
    expect(result.reason).toContain("503 unavailable");
  });
});
