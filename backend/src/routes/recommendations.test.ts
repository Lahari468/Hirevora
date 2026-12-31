import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import request from "supertest";

vi.mock("../utils/prismaClient.js", () => ({
  prisma: {
    candidateProfile: { findUnique: vi.fn() },
    job: { findMany: vi.fn(), findUnique: vi.fn() },
    application: { findMany: vi.fn() },
    $queryRaw: vi.fn(),
    $executeRaw: vi.fn(),
  },
}));

vi.mock("../services/embeddingService.js", () => ({
  ensureCandidateEmbedding: vi.fn().mockResolvedValue({ status: "cached" }),
  ensureJobEmbedding: vi.fn().mockResolvedValue({ status: "cached" }),
  getJobCosineSimilaritiesForCandidate: vi.fn().mockResolvedValue(new Map()),
  getCandidateCosineSimilaritiesForJob: vi.fn().mockResolvedValue(new Map()),
}));

import { prisma } from "../utils/prismaClient.js";
import {
  ensureCandidateEmbedding,
  ensureJobEmbedding,
  getCandidateCosineSimilaritiesForJob,
  getJobCosineSimilaritiesForCandidate,
} from "../services/embeddingService.js";
import { generateAccessToken } from "../utils/jwt.js";

function mockFn<T extends (...args: never[]) => unknown>(fn: T) {
  return fn as unknown as ReturnType<typeof vi.fn>;
}

const CAND_USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CAND_PROFILE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const RECRUITER_A = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const RECRUITER_B = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const JOB_ID = "11111111-1111-4111-8111-111111111111";
const JOB_ID_2 = "22222222-2222-4222-8222-222222222222";

describe("Phase 30 — Recommendation APIs", () => {
  let app: import("express").Application;

  beforeAll(async () => {
    const { createApp } = await import("../app.js");
    app = createApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("GET /api/candidates/me/recommended-jobs", () => {
    it("enforces candidate authentication and role authorization", async () => {
      const unauth = await request(app).get("/api/candidates/me/recommended-jobs");
      expect(unauth.status).toBe(401);

      const recruiterToken = generateAccessToken(RECRUITER_A, "RECRUITER");
      const wrongRole = await request(app)
        .get("/api/candidates/me/recommended-jobs")
        .set("Authorization", `Bearer ${recruiterToken}`);
      expect(wrongRole.status).toBe(403);
    });

    it("queries only OPEN jobs and returns ranked hybrid match breakdown", async () => {
      mockFn(prisma.candidateProfile.findUnique).mockResolvedValueOnce({
        id: CAND_PROFILE,
        headline: "Backend Engineer",
        bio: "Node & TS",
        location: "Remote",
        experienceYears: 4,
        education: "B.S. CS",
        skills: [{ skill: { name: "TypeScript" } }],
        resumes: [],
        applications: [{ jobId: JOB_ID_2 }],
        savedJobs: [{ jobId: JOB_ID }],
      });

      mockFn(prisma.job.findMany).mockResolvedValueOnce([
        {
          id: JOB_ID,
          title: "Senior TypeScript Engineer",
          description: "Build APIs",
          location: "Remote",
          employmentType: "FULL_TIME",
          experienceMin: 3,
          experienceMax: 6,
          salaryMin: null,
          salaryMax: null,
          createdAt: new Date("2026-10-01T00:00:00Z"),
          company: { id: "comp-1", name: "Acme", location: "Remote", logoUrl: null },
          skills: [
            { isRequired: true, skill: { name: "TypeScript" } },
            { isRequired: false, skill: { name: "Docker" } },
          ],
        },
        {
          id: JOB_ID_2,
          title: "Python Data Engineer",
          description: "ETL pipelines",
          location: "NYC",
          employmentType: "FULL_TIME",
          experienceMin: 5,
          experienceMax: 8,
          salaryMin: null,
          salaryMax: null,
          createdAt: new Date("2026-10-02T00:00:00Z"),
          company: { id: "comp-2", name: "Beta", location: "NYC", logoUrl: null },
          skills: [{ isRequired: true, skill: { name: "Python" } }],
        },
      ]);

      mockFn(getJobCosineSimilaritiesForCandidate).mockResolvedValueOnce(
        new Map([
          [JOB_ID, 0.85],
          [JOB_ID_2, 0.3],
        ])
      );

      const token = generateAccessToken(CAND_USER, "CANDIDATE");
      const res = await request(app)
        .get("/api/candidates/me/recommended-jobs?page=1&limit=10")
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(prisma.job.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { status: "OPEN" } })
      );
      expect(res.body.data.items).toHaveLength(2);
      expect(res.body.data.items[0].job.id).toBe(JOB_ID);
      expect(res.body.data.items[0].isSaved).toBe(true);
      expect(res.body.data.items[0].hasApplied).toBe(false);
      expect(res.body.data.items[0].matchedSkills).toEqual(["TypeScript"]);
      expect(res.body.data.items[0].missingPreferredSkills).toEqual(["Docker"]);
    });
  });

  describe("GET /api/recruiters/jobs/:jobId/recommended-candidates", () => {
    it("enforces recruiter job ownership (403 for non-owner)", async () => {
      mockFn(prisma.job.findUnique).mockResolvedValueOnce({
        id: JOB_ID,
        recruiterId: RECRUITER_A,
        title: "Backend Engineer",
        status: "OPEN",
        skills: [],
      });

      const otherToken = generateAccessToken(RECRUITER_B, "RECRUITER");
      const res = await request(app)
        .get(`/api/recruiters/jobs/${JOB_ID}/recommended-candidates`)
        .set("Authorization", `Bearer ${otherToken}`);

      expect(res.status).toBe(403);
      expect(prisma.application.findMany).not.toHaveBeenCalled();
    });

    it("recommends only applicants for that job and strips private PII / raw resume text", async () => {
      mockFn(prisma.job.findUnique).mockResolvedValueOnce({
        id: JOB_ID,
        recruiterId: RECRUITER_A,
        title: "Backend Engineer",
        description: "Build Node.js APIs",
        location: "Remote",
        employmentType: "FULL_TIME",
        experienceMin: 2,
        experienceMax: 5,
        status: "OPEN",
        skills: [{ isRequired: true, skill: { name: "TypeScript" } }],
      });

      mockFn(prisma.application.findMany).mockResolvedValueOnce([
        {
          id: "app-1",
          status: "APPLIED",
          appliedAt: new Date("2026-10-03T00:00:00Z"),
          candidate: {
            id: CAND_PROFILE,
            headline: "TS Developer",
            bio: "API specialist",
            location: "Remote",
            experienceYears: 4,
            education: "B.S. CS",
            user: { name: "Alice" },
            skills: [{ skill: { name: "TypeScript" } }],
            resumes: [],
          },
        },
      ]);

      mockFn(getCandidateCosineSimilaritiesForJob).mockResolvedValueOnce(
        new Map([[CAND_PROFILE, 0.9]])
      );

      const ownerToken = generateAccessToken(RECRUITER_A, "RECRUITER");
      const res = await request(app)
        .get(`/api/recruiters/jobs/${JOB_ID}/recommended-candidates`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(prisma.application.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { jobId: JOB_ID } })
      );
      const item = res.body.data.items[0];
      expect(item.candidate.name).toBe("Alice");
      expect(item.candidate).not.toHaveProperty("email");
      expect(item.candidate).not.toHaveProperty("phone");
      expect(item.candidate).not.toHaveProperty("extractedText");
      expect(item.matchedSkills).toEqual(["TypeScript"]);
    });

    it("supports read-only demo sessions with skill and experience matching without writing embeddings", async () => {
      mockFn(prisma.candidateProfile.findUnique).mockResolvedValueOnce({
        id: CAND_PROFILE,
        userId: CAND_USER,
        headline: "Full Stack Engineer",
        bio: "React & Node",
        location: "Remote",
        experienceYears: 3,
        education: "B.Tech",
        skills: [{ skill: { name: "TypeScript" } }, { skill: { name: "React" } }],
        resumes: [],
        applications: [],
        savedJobs: [],
      });

      mockFn(prisma.job.findMany).mockResolvedValueOnce([
        {
          id: JOB_ID,
          title: "React Engineer",
          description: "Frontend role",
          location: "Remote",
          employmentType: "FULL_TIME",
          experienceMin: 2,
          experienceMax: 5,
          salaryMin: null,
          salaryMax: null,
          createdAt: new Date("2026-10-01T00:00:00Z"),
          company: { id: "c1", name: "Cobalt", location: "Remote", logoUrl: null },
          skills: [{ isRequired: true, skill: { name: "React" } }],
        },
      ]);

      mockFn(getJobCosineSimilaritiesForCandidate).mockResolvedValueOnce(new Map());

      const demoCandidateToken = generateAccessToken(
        CAND_USER,
        "CANDIDATE",
        "hirevora-public-demo-v1"
      );
      const res = await request(app)
        .get("/api/candidates/me/recommended-jobs")
        .set("Authorization", `Bearer ${demoCandidateToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.items[0].breakdown.skillOverlap.available).toBe(true);
      expect(res.body.data.items[0].breakdown.experienceFit.available).toBe(true);
      expect(res.body.data.items[0].breakdown.semanticSimilarity.available).toBe(false);
      expect(ensureCandidateEmbedding).not.toHaveBeenCalled();
      expect(ensureJobEmbedding).not.toHaveBeenCalled();
    });
  });
});
