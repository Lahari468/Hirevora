import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import request from "supertest";

vi.mock("../utils/prismaClient.js", () => ({
  prisma: {
    job: { findUnique: vi.fn(), findMany: vi.fn() },
    application: { findUnique: vi.fn(), findMany: vi.fn() },
    candidateProfile: { findUnique: vi.fn() },
    assistantConversation: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      delete: vi.fn(),
    },
    assistantMessage: { findMany: vi.fn() },
    $queryRaw: vi.fn(),
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}));

vi.mock("../services/ragRetrievalService.js", () => ({
  retrieveAuthorizedRagChunks: vi.fn(),
}));

vi.mock("../services/ragContextService.js", async () => {
  const actual = await vi.importActual<typeof import("../services/ragContextService.js")>(
    "../services/ragContextService.js"
  );
  return {
    ...actual,
    buildStructuredRagContext: vi.fn(),
  };
});

vi.mock("../services/ragIngestionService.js", async () => {
  const actual = await vi.importActual<typeof import("../services/ragIngestionService.js")>(
    "../services/ragIngestionService.js"
  );
  return {
    ...actual,
    syncAllAllowlistedPlatformDocs: vi.fn(),
    syncAllowlistedPlatformDoc: vi.fn(),
  };
});

import { prisma } from "../utils/prismaClient.js";
import { AppError, NotFoundError } from "../types/index.js";
import { generateAccessToken } from "../utils/jwt.js";
import { retrieveAuthorizedRagChunks } from "../services/ragRetrievalService.js";
import { buildStructuredRagContext } from "../services/ragContextService.js";
import { setAssistantGeneratorForTest } from "../services/ragAssistantService.js";
import * as ragIngestionService from "../services/ragIngestionService.js";

function mockFn<T extends (...args: never[]) => unknown>(fn: T) {
  return fn as unknown as ReturnType<typeof vi.fn>;
}

const CAND_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CAND_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const REC_A = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const REC_B = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ADMIN_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const JOB_ID = "11111111-1111-4111-8111-111111111111";
const APP_ID = "22222222-2222-4222-8222-222222222222";
const CONV_ID = "33333333-3333-4333-8333-333333333333";

function setupTxPersistence(answer: string, citations: unknown[] = []) {
  mockFn(prisma.$transaction).mockImplementationOnce(
    async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        assistantConversation: {
          create: vi.fn().mockResolvedValue({ id: CONV_ID, title: "Test chat" }),
          update: vi.fn().mockResolvedValue({ id: CONV_ID, title: "Test chat" }),
        },
        assistantMessage: {
          create: vi
            .fn()
            .mockResolvedValueOnce({
              id: "m-user",
              sender: "USER",
              content: "Question",
              citations: null,
              insufficientContext: false,
              createdAt: new Date(),
            })
            .mockResolvedValueOnce({
              id: "m-ast",
              sender: "ASSISTANT",
              content: answer,
              citations,
              insufficientContext: false,
              createdAt: new Date(),
            }),
        },
      })
  );
}

describe("Assistant API (/api/assistant)", () => {
  let app: import("express").Application;

  beforeAll(async () => {
    const { createApp } = await import("../app.js");
    app = createApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    setAssistantGeneratorForTest(null);
  });

  afterEach(() => {
    setAssistantGeneratorForTest(null);
  });

  it("rejects unauthenticated requests and invalid payloads/UUIDs", async () => {
    const unauth = await request(app).post("/api/assistant/chat").send({ message: "Hi" });
    expect(unauth.status).toBe(401);

    const token = generateAccessToken(CAND_A, "CANDIDATE");

    const emptyMsg = await request(app)
      .post("/api/assistant/chat")
      .set("Authorization", `Bearer ${token}`)
      .send({ message: "   " });
    expect(emptyMsg.status).toBe(400);

    const badUuid = await request(app)
      .get("/api/assistant/conversations/not-a-uuid")
      .set("Authorization", `Bearer ${token}`);
    expect(badUuid.status).toBe(400);

    const missingContextId = await request(app)
      .post("/api/assistant/chat")
      .set("Authorization", `Bearer ${token}`)
      .send({ message: "Explain", contextType: "JOB" });
    expect(missingContextId.status).toBe(400);
  });

  it("enforces candidate/recruiter/admin role and job/application ownership", async () => {
    // Candidate -> CLOSED job rejected
    mockFn(retrieveAuthorizedRagChunks).mockRejectedValueOnce(new NotFoundError("Job not found"));
    mockFn(buildStructuredRagContext).mockResolvedValueOnce({ role: "CANDIDATE" });

    const candToken = generateAccessToken(CAND_A, "CANDIDATE");
    const closedJobRes = await request(app)
      .post("/api/assistant/chat")
      .set("Authorization", `Bearer ${candToken}`)
      .send({ message: "Explain job", contextType: "JOB", contextId: JOB_ID });
    expect(closedJobRes.status).toBe(404);

    // Candidate -> another candidate's APPLICATION rejected (403)
    mockFn(prisma.application.findUnique).mockResolvedValueOnce({
      id: APP_ID,
      status: "APPLIED",
      jobId: JOB_ID,
      appliedAt: new Date(),
      candidate: { userId: CAND_B },
      job: { id: JOB_ID, title: "SWE", status: "OPEN", recruiterId: REC_A },
    });
    const otherAppRes = await request(app)
      .post("/api/assistant/chat")
      .set("Authorization", `Bearer ${candToken}`)
      .send({ message: "Status?", contextType: "APPLICATION", contextId: APP_ID });
    expect(otherAppRes.status).toBe(403);

    // Candidate -> own APPLICATION succeeds (200)
    mockFn(prisma.application.findUnique).mockResolvedValueOnce({
      id: APP_ID,
      status: "SHORTLISTED",
      jobId: JOB_ID,
      appliedAt: new Date(),
      candidate: { userId: CAND_A },
      job: { id: JOB_ID, title: "SWE", status: "OPEN", recruiterId: REC_A },
    });
    mockFn(retrieveAuthorizedRagChunks).mockResolvedValueOnce([]);
    mockFn(buildStructuredRagContext).mockResolvedValueOnce({ role: "CANDIDATE" });
    setAssistantGeneratorForTest(async () =>
      JSON.stringify({ answer: "Your application is SHORTLISTED.", citedChunkIds: [], insufficientContext: false })
    );
    setupTxPersistence("Your application is SHORTLISTED.");

    const ownAppRes = await request(app)
      .post("/api/assistant/chat")
      .set("Authorization", `Bearer ${candToken}`)
      .send({ message: "Status?", contextType: "APPLICATION", contextId: APP_ID });
    expect(ownAppRes.status).toBe(200);
    expect(ownAppRes.body.data.assistantMessage.content).toContain("SHORTLISTED");

    // Recruiter B -> Recruiter A's application rejected (403)
    mockFn(prisma.application.findUnique).mockResolvedValueOnce({
      id: APP_ID,
      status: "SHORTLISTED",
      jobId: JOB_ID,
      appliedAt: new Date(),
      candidate: { userId: CAND_A },
      job: { id: JOB_ID, title: "SWE", status: "OPEN", recruiterId: REC_A },
    });
    const recBToken = generateAccessToken(REC_B, "RECRUITER");
    const recBAppRes = await request(app)
      .post("/api/assistant/chat")
      .set("Authorization", `Bearer ${recBToken}`)
      .send({ message: "Summarize", contextType: "APPLICATION", contextId: APP_ID });
    expect(recBAppRes.status).toBe(403);

    // Admin -> APPLICATION context rejected (403)
    const adminToken = generateAccessToken(ADMIN_ID, "ADMIN");
    const adminAppRes = await request(app)
      .post("/api/assistant/chat")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ message: "Show app", contextType: "APPLICATION", contextId: APP_ID });
    expect(adminAppRes.status).toBe(403);
  });

  it("deduplicates multiple chunks from the same source in serialized citations", async () => {
    mockFn(retrieveAuthorizedRagChunks).mockResolvedValueOnce([
      {
        chunkId: "readme-chunk-0",
        sourceType: "PLATFORM_DOC",
        sourceId: "platform-readme",
        chunkIndex: 0,
        title: "Hirevora Platform Overview (README)",
        content: "Overview part 1",
        similarity: 0.89,
        metadata: {},
      },
      {
        chunkId: "readme-chunk-1",
        sourceType: "PLATFORM_DOC",
        sourceId: "platform-readme",
        chunkIndex: 1,
        title: "Hirevora Platform Overview (README)",
        content: "Overview part 2",
        similarity: 0.85,
        metadata: {},
      },
    ]);
    mockFn(buildStructuredRagContext).mockResolvedValueOnce({ role: "ADMIN" });
    setAssistantGeneratorForTest(async () =>
      JSON.stringify({
        answer: "Hirevora is an ATS platform.",
        citedChunkIds: ["readme-chunk-0", "readme-chunk-1"],
        insufficientContext: false,
      })
    );
    setupTxPersistence("Hirevora is an ATS platform.", [
      {
        chunkId: "readme-chunk-0",
        sourceType: "PLATFORM_DOC",
        sourceId: "platform-readme",
        title: "Hirevora Platform Overview (README)",
        similarity: 0.89,
      },
    ]);

    const adminToken = generateAccessToken(ADMIN_ID, "ADMIN");
    const res = await request(app)
      .post("/api/assistant/chat")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ message: "What is Hirevora?", contextType: "GENERAL" });

    expect(res.status).toBe(200);
    expect(res.body.data.assistantMessage.citations).toHaveLength(1);
    expect(res.body.data.assistantMessage.citations[0].sourceId).toBe("platform-readme");
  });

  it("enforces conversation list, get, and delete ownership and cross-role isolation", async () => {
    const candAToken = generateAccessToken(CAND_A, "CANDIDATE");
    const candBToken = generateAccessToken(CAND_B, "CANDIDATE");
    const recAToken = generateAccessToken(CAND_A, "RECRUITER");

    mockFn(prisma.assistantConversation.findMany).mockResolvedValueOnce([]);
    mockFn(prisma.assistantConversation.count).mockResolvedValueOnce(0);
    const listRes = await request(app)
      .get("/api/assistant/conversations?page=1&limit=10")
      .set("Authorization", `Bearer ${candAToken}`);
    expect(listRes.status).toBe(200);
    expect(prisma.assistantConversation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: CAND_A, role: "CANDIDATE" },
        orderBy: { updatedAt: "desc" },
      })
    );

    // Cross-user GET & DELETE -> 403
    mockFn(prisma.assistantConversation.findUnique).mockResolvedValue({
      id: CONV_ID,
      userId: CAND_A,
      role: "CANDIDATE",
      title: "Private",
      contextType: "GENERAL",
      contextId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const getOther = await request(app)
      .get(`/api/assistant/conversations/${CONV_ID}`)
      .set("Authorization", `Bearer ${candBToken}`);
    expect(getOther.status).toBe(403);

    const delOther = await request(app)
      .delete(`/api/assistant/conversations/${CONV_ID}`)
      .set("Authorization", `Bearer ${candBToken}`);
    expect(delOther.status).toBe(403);

    // Cross-role GET -> 403
    const getWrongRole = await request(app)
      .get(`/api/assistant/conversations/${CONV_ID}`)
      .set("Authorization", `Bearer ${recAToken}`);
    expect(getWrongRole.status).toBe(403);

    // Owner DELETE -> 200
    mockFn(prisma.assistantConversation.delete).mockResolvedValueOnce({ id: CONV_ID });
    const delOwner = await request(app)
      .delete(`/api/assistant/conversations/${CONV_ID}`)
      .set("Authorization", `Bearer ${candAToken}`);
    expect(delOwner.status).toBe(200);
  });

  it("enforces ADMIN-only reindex endpoint and allowlist validation", async () => {
    const candToken = generateAccessToken(CAND_A, "CANDIDATE");
    const adminToken = generateAccessToken(ADMIN_ID, "ADMIN");

    const candReindex = await request(app)
      .post("/api/assistant/docs/reindex")
      .set("Authorization", `Bearer ${candToken}`)
      .send({});
    expect(candReindex.status).toBe(403);

    const badDocKey = await request(app)
      .post("/api/assistant/docs/reindex")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ docKeys: ["../backend/.env"] });
    expect(badDocKey.status).toBe(400);

    mockFn(ragIngestionService.syncAllAllowlistedPlatformDocs).mockResolvedValueOnce([
      {
        sourceType: "PLATFORM_DOC",
        sourceId: "platform-policies",
        status: "cached",
        totalChunks: 1,
        embeddedChunks: 0,
        reusedChunks: 1,
        removedObsoleteChunks: 0,
      },
    ]);

    const okReindex = await request(app)
      .post("/api/assistant/docs/reindex")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({});
    expect(okReindex.status).toBe(200);
    expect(okReindex.body.data.results[0].status).toBe("cached");
  });

  it("handles provider failures safely without exposing stack traces or credentials", async () => {
    mockFn(retrieveAuthorizedRagChunks).mockResolvedValueOnce([]);
    mockFn(buildStructuredRagContext).mockResolvedValueOnce({ role: "ADMIN" });
    setAssistantGeneratorForTest(async () => {
      throw new AppError(502, "AI_PROVIDER_UNAVAILABLE", "AI provider returned server error (503)");
    });

    const adminToken = generateAccessToken(ADMIN_ID, "ADMIN");
    const res = await request(app)
      .post("/api/assistant/chat")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ message: "What is Hirevora?" });

    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("AI_PROVIDER_UNAVAILABLE");
    expect(JSON.stringify(res.body)).not.toContain("AI_API_KEY");
    expect(JSON.stringify(res.body)).not.toContain("stack");
  });

  it("enforces rate limiting on POST /api/assistant/chat", async () => {
    mockFn(retrieveAuthorizedRagChunks).mockResolvedValue([]);
    mockFn(buildStructuredRagContext).mockResolvedValue({ role: "ADMIN" });
    setAssistantGeneratorForTest(async () =>
      JSON.stringify({ answer: "ok", citedChunkIds: [], insufficientContext: false })
    );
    mockFn(prisma.$transaction).mockImplementation(
      async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          assistantConversation: {
            create: vi.fn().mockResolvedValue({ id: CONV_ID, title: "Rate check" }),
          },
          assistantMessage: {
            create: vi.fn().mockResolvedValue({
              id: "m1",
              sender: "ASSISTANT",
              content: "ok",
              citations: [],
              insufficientContext: false,
              createdAt: new Date(),
            }),
          },
        })
    );

    const adminToken = generateAccessToken(ADMIN_ID, "ADMIN");
    let got429 = false;
    for (let i = 0; i < 25; i++) {
      const r = await request(app)
        .post("/api/assistant/chat")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ message: "Rate limit check" });
      if (r.status === 429) {
        got429 = true;
        expect(r.body.error.code).toBe("TOO_MANY_REQUESTS");
        break;
      }
    }
    expect(got429).toBe(true);
  });
});
