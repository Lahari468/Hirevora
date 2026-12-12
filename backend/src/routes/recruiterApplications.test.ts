import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import request from "supertest";

vi.mock("../utils/prismaClient.js", () => ({
  prisma: {
    application: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
  },
}));

import { prisma } from "../utils/prismaClient.js";
import { generateAccessToken } from "../utils/jwt.js";

function mockFn<T extends (...args: never[]) => unknown>(fn: T) {
  return fn as unknown as ReturnType<typeof vi.fn>;
}

const RECRUITER_ID = "11111111-1111-4111-8111-111111111111";
const CANDIDATE_ID = "22222222-2222-4222-8222-222222222222";

describe("GET /api/recruiters/applications — recruiter-wide applications API", () => {
  let app: import("express").Application;

  beforeAll(async () => {
    const { createApp } = await import("../app.js");
    app = createApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated requests with 401", async () => {
    const res = await request(app).get("/api/recruiters/applications");
    expect(res.status).toBe(401);
  });

  it("rejects non-RECRUITER roles with 403", async () => {
    const token = generateAccessToken(CANDIDATE_ID, "CANDIDATE");
    const res = await request(app)
      .get("/api/recruiters/applications")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  it("scopes queries strictly to jobs owned by the authenticated recruiter and returns paginated items", async () => {
    const now = new Date();
    mockFn(prisma.application.findMany).mockResolvedValueOnce([
      {
        id: "app-1",
        status: "APPLIED",
        appliedAt: now,
        updatedAt: now,
        job: {
          id: "job-1",
          title: "Backend Engineer",
          location: "Remote",
          employmentType: "FULL_TIME",
          status: "OPEN",
        },
        candidate: {
          id: "cand-1",
          user: { name: "Alice", email: "alice@example.com" },
        },
      },
    ]);
    mockFn(prisma.application.count).mockResolvedValueOnce(12);

    const token = generateAccessToken(RECRUITER_ID, "RECRUITER");
    const res = await request(app)
      .get("/api/recruiters/applications?page=2&limit=5&status=APPLIED&search=alice")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0].job.title).toBe("Backend Engineer");
    expect(res.body.data.pagination).toEqual({
      page: 2,
      limit: 5,
      total: 12,
      totalPages: 3,
    });

    const findManyArg = mockFn(prisma.application.findMany).mock.calls[0][0] as {
      where: Record<string, unknown>;
      skip: number;
      take: number;
    };
    expect(findManyArg.where.job).toEqual({ recruiterId: RECRUITER_ID });
    expect(findManyArg.where.status).toBe("APPLIED");
    expect(findManyArg.skip).toBe(5);
    expect(findManyArg.take).toBe(5);
  });

  it("adds a demo namespace filter to recruiter application queries", async () => {
    mockFn(prisma.application.findMany).mockResolvedValueOnce([]);
    mockFn(prisma.application.count).mockResolvedValueOnce(0);

    const namespace = "hirevora-public-demo-v1";
    const token = generateAccessToken(RECRUITER_ID, "RECRUITER", namespace);
    const res = await request(app)
      .get("/api/recruiters/applications")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    const findManyArg = mockFn(prisma.application.findMany).mock.calls[0][0] as {
      where: { demoNamespace?: string; job: { recruiterId: string; demoNamespace?: string } };
    };
    expect(findManyArg.where.demoNamespace).toBe(namespace);
    expect(findManyArg.where.job).toEqual({ recruiterId: RECRUITER_ID, demoNamespace: namespace });
  });
});
