import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import request from "supertest";

vi.mock("../utils/prismaClient.js", () => ({
  prisma: {
    candidateProfile: { findUnique: vi.fn() },
    resume: { findUnique: vi.fn() },
    resumeAnalysis: { upsert: vi.fn(), update: vi.fn() },
    skill: { findMany: vi.fn(), create: vi.fn() },
    candidateSkill: { findMany: vi.fn(), createMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("../utils/pdfExtractor.js", () => ({
  extractResumeTextFromStorage: vi.fn(),
}));

import { prisma } from "../utils/prismaClient.js";
import { extractResumeTextFromStorage } from "../utils/pdfExtractor.js";
import { setResumeParserProviderForTest } from "../services/aiProvider.js";
import { generateAccessToken } from "../utils/jwt.js";
import { ValidationError } from "../types/index.js";

function mockFn<T extends (...args: never[]) => unknown>(fn: T) {
  return fn as unknown as ReturnType<typeof vi.fn>;
}

const RESUME_ID = "11111111-1111-4111-8111-111111111111";
const CAND_A_USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CAND_A_PROFILE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const CAND_B_PROFILE = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const RECRUITER_A = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const RECRUITER_B = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

const SAMPLE_PARSED = {
  contact: {
    fullName: "Alice",
    email: "alice@example.com",
    phone: null,
    location: "Remote",
    linkedinUrl: null,
    githubUrl: null,
    portfolioUrl: null,
  },
  summary: "Full-stack developer",
  education: [{ institution: "State Univ", degree: "B.S.", fieldOfStudy: "CS", startDate: null, endDate: null }],
  experience: [{ company: "Acme", role: "Engineer", startDate: "2023", endDate: "2025", location: null, highlights: [] }],
  projects: [],
  technicalSkills: ["ts", "reactjs"],
  toolsAndTechnologies: ["docker"],
  certifications: [],
};

describe("Phase 29 — Resume Analysis & Skill Intelligence API", () => {
  let app: import("express").Application;

  beforeAll(async () => {
    const { createApp } = await import("../app.js");
    app = createApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    setResumeParserProviderForTest(null);
  });

  it("blocks unauthenticated and cross-candidate access to resume analysis", async () => {
    const unauth = await request(app).post(`/api/candidates/me/resumes/${RESUME_ID}/analyze`);
    expect(unauth.status).toBe(401);

    mockFn(prisma.candidateProfile.findUnique).mockResolvedValueOnce({ id: CAND_A_PROFILE });
    mockFn(prisma.resume.findUnique).mockResolvedValueOnce({
      id: RESUME_ID,
      candidateId: CAND_B_PROFILE,
      fileName: "b.pdf",
      fileUrl: "/uploads/resumes/b.pdf",
      analysis: null,
    });

    const token = generateAccessToken(CAND_A_USER, "CANDIDATE");
    const idor = await request(app)
      .get(`/api/candidates/me/resumes/${RESUME_ID}/analysis`)
      .set("Authorization", `Bearer ${token}`);
    expect(idor.status).toBe(404);
  });

  it("analyzes an owned resume using mocked LLM provider and normalizes skills", async () => {
    setResumeParserProviderForTest({
      parseResumeText: vi.fn().mockResolvedValue(SAMPLE_PARSED),
    });
    mockFn(extractResumeTextFromStorage).mockResolvedValueOnce("Alice TypeScript React Docker");
    mockFn(prisma.candidateProfile.findUnique).mockResolvedValueOnce({ id: CAND_A_PROFILE });
    mockFn(prisma.resume.findUnique).mockResolvedValueOnce({
      id: RESUME_ID,
      candidateId: CAND_A_PROFILE,
      fileName: "alice.pdf",
      fileUrl: `/uploads/resumes/${RESUME_ID}.pdf`,
      analysis: null,
    });
    mockFn(prisma.resumeAnalysis.upsert).mockResolvedValueOnce({});
    mockFn(prisma.skill.findMany).mockResolvedValueOnce([{ name: "TypeScript" }]);
    mockFn(prisma.resumeAnalysis.update).mockResolvedValueOnce({
      status: "COMPLETED",
      parsedData: {
        ...SAMPLE_PARSED,
        technicalSkills: ["TypeScript", "React"],
        toolsAndTechnologies: ["Docker"],
      },
      errorMessage: null,
      analyzedAt: new Date(),
      confirmedAt: null,
    });
    mockFn(prisma.candidateSkill.findMany).mockResolvedValueOnce([]);

    const token = generateAccessToken(CAND_A_USER, "CANDIDATE");
    const res = await request(app)
      .post(`/api/candidates/me/resumes/${RESUME_ID}/analyze`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("COMPLETED");
    expect(res.body.data.parsedData.technicalSkills).toEqual(["TypeScript", "React"]);
    expect(res.body.data.parsedData.toolsAndTechnologies).toEqual(["Docker"]);
  });

  it("records FAILED status when PDF extraction rejects a scanned PDF", async () => {
    mockFn(extractResumeTextFromStorage).mockRejectedValueOnce(
      new ValidationError("This PDF appears to be scanned or image-only")
    );
    mockFn(prisma.candidateProfile.findUnique).mockResolvedValueOnce({ id: CAND_A_PROFILE });
    mockFn(prisma.resume.findUnique).mockResolvedValueOnce({
      id: RESUME_ID,
      candidateId: CAND_A_PROFILE,
      fileName: "scan.pdf",
      fileUrl: `/uploads/resumes/${RESUME_ID}.pdf`,
      analysis: null,
    });
    mockFn(prisma.resumeAnalysis.upsert).mockResolvedValueOnce({});
    mockFn(prisma.resumeAnalysis.update).mockResolvedValueOnce({});

    const token = generateAccessToken(CAND_A_USER, "CANDIDATE");
    const res = await request(app)
      .post(`/api/candidates/me/resumes/${RESUME_ID}/analyze`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(400);
    expect(prisma.resumeAnalysis.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "FAILED" }),
      })
    );
  });

  it("saves confirmed skills with isVerified=false and deduplicates against existing taxonomy", async () => {
    mockFn(prisma.candidateProfile.findUnique).mockResolvedValue({ id: CAND_A_PROFILE });
    mockFn(prisma.resume.findUnique).mockResolvedValue({
      id: RESUME_ID,
      candidateId: CAND_A_PROFILE,
      fileName: "alice.pdf",
      fileUrl: `/uploads/resumes/${RESUME_ID}.pdf`,
      analysis: {
        status: "COMPLETED",
        parsedData: SAMPLE_PARSED,
        errorMessage: null,
        analyzedAt: new Date(),
        confirmedAt: new Date(),
      },
    });
    mockFn(prisma.skill.findMany).mockResolvedValueOnce([{ id: "skill-ts", name: "TypeScript" }]);

    const txSkillCreate = vi.fn().mockResolvedValue({ id: "skill-react" });
    const txCandSkillCreateMany = vi.fn().mockResolvedValue({ count: 2 });
    const txAnalysisUpdate = vi.fn().mockResolvedValue({});

    mockFn(prisma.$transaction).mockImplementationOnce(async (fn: (tx: unknown) => unknown) =>
      fn({
        skill: { create: txSkillCreate },
        candidateSkill: { createMany: txCandSkillCreateMany },
        resumeAnalysis: { update: txAnalysisUpdate },
      })
    );
    mockFn(prisma.candidateSkill.findMany).mockResolvedValueOnce([
      { isVerified: false, skill: { id: "skill-ts", name: "TypeScript" } },
      { isVerified: false, skill: { id: "skill-react", name: "React" } },
    ]);

    const token = generateAccessToken(CAND_A_USER, "CANDIDATE");
    const res = await request(app)
      .post(`/api/candidates/me/resumes/${RESUME_ID}/analysis/confirm-skills`)
      .set("Authorization", `Bearer ${token}`)
      .send({ skills: ["ts", "TypeScript", "reactjs"] });

    expect(res.status).toBe(200);
    expect(txSkillCreate).toHaveBeenCalledOnce();
    expect(txCandSkillCreateMany).toHaveBeenCalledWith({
      data: [
        { candidateId: CAND_A_PROFILE, skillId: "skill-ts", isVerified: false },
        { candidateId: CAND_A_PROFILE, skillId: "skill-react", isVerified: false },
      ],
      skipDuplicates: true,
    });
  });

  it("restricts recruiter resume analysis access strictly to authorized job applications", async () => {
    mockFn(prisma.resume.findUnique).mockResolvedValueOnce({
      id: RESUME_ID,
      candidateId: CAND_A_PROFILE,
      fileName: "alice.pdf",
      analysis: { status: "COMPLETED", parsedData: SAMPLE_PARSED, analyzedAt: new Date(), confirmedAt: null },
      applications: [{ job: { recruiterId: RECRUITER_A } }],
    });

    const unauthToken = generateAccessToken(RECRUITER_B, "RECRUITER");
    const forbidden = await request(app)
      .get(`/api/recruiters/resumes/${RESUME_ID}/analysis`)
      .set("Authorization", `Bearer ${unauthToken}`);
    expect(forbidden.status).toBe(404);

    mockFn(prisma.resume.findUnique).mockResolvedValueOnce({
      id: RESUME_ID,
      candidateId: CAND_A_PROFILE,
      fileName: "alice.pdf",
      analysis: { status: "COMPLETED", parsedData: SAMPLE_PARSED, analyzedAt: new Date(), confirmedAt: null },
      applications: [{ job: { recruiterId: RECRUITER_A } }],
    });
    mockFn(prisma.candidateSkill.findMany).mockResolvedValueOnce([]);

    const authToken = generateAccessToken(RECRUITER_A, "RECRUITER");
    const allowed = await request(app)
      .get(`/api/recruiters/resumes/${RESUME_ID}/analysis`)
      .set("Authorization", `Bearer ${authToken}`);
    expect(allowed.status).toBe(200);
    expect(allowed.body.data).not.toHaveProperty("extractedText");
  });

  it("updates existing ResumeAnalysis record on retry without duplicates and preserves parsedData on failure", async () => {
    const parseMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("AI provider returned server error (503)"))
      .mockResolvedValueOnce(SAMPLE_PARSED);
    setResumeParserProviderForTest({ parseResumeText: parseMock });
    mockFn(extractResumeTextFromStorage).mockResolvedValue("Alice TypeScript React Docker");
    mockFn(prisma.skill.findMany).mockResolvedValue([]);
    mockFn(prisma.candidateSkill.findMany).mockResolvedValue([]);

    // Attempt 1: fails -> marks status FAILED without overwriting parsedData
    mockFn(prisma.candidateProfile.findUnique).mockResolvedValueOnce({ id: CAND_A_PROFILE });
    mockFn(prisma.resume.findUnique).mockResolvedValueOnce({
      id: RESUME_ID,
      candidateId: CAND_A_PROFILE,
      fileName: "alice.pdf",
      fileUrl: "/uploads/resumes/alice.pdf",
      analysis: null,
    });
    mockFn(prisma.resumeAnalysis.upsert).mockResolvedValueOnce({ id: "an-1", status: "PENDING" });
    mockFn(prisma.resumeAnalysis.update).mockResolvedValueOnce({ id: "an-1", status: "FAILED" });

    const token = generateAccessToken(CAND_A_USER, "CANDIDATE");
    const failedRes = await request(app)
      .post(`/api/candidates/me/resumes/${RESUME_ID}/analyze`)
      .set("Authorization", `Bearer ${token}`);
    expect(failedRes.status).toBe(500);
    expect(prisma.resumeAnalysis.update).toHaveBeenCalledWith({
      where: { resumeId: RESUME_ID },
      data: {
        status: "FAILED",
        errorMessage: "AI provider returned server error (503)",
      },
    });

    // Attempt 2: retry -> upserts same resumeId and updates to COMPLETED
    mockFn(prisma.candidateProfile.findUnique).mockResolvedValueOnce({ id: CAND_A_PROFILE });
    mockFn(prisma.resume.findUnique).mockResolvedValueOnce({
      id: RESUME_ID,
      candidateId: CAND_A_PROFILE,
      fileName: "alice.pdf",
      fileUrl: "/uploads/resumes/alice.pdf",
      analysis: { id: "an-1", status: "FAILED" },
    });
    mockFn(prisma.resumeAnalysis.upsert).mockResolvedValueOnce({ id: "an-1", status: "PENDING" });
    mockFn(prisma.resumeAnalysis.update).mockResolvedValueOnce({
      id: "an-1",
      resumeId: RESUME_ID,
      status: "COMPLETED",
      parsedData: SAMPLE_PARSED,
      errorMessage: null,
      analyzedAt: new Date(),
      confirmedAt: null,
    });

    const retryRes = await request(app)
      .post(`/api/candidates/me/resumes/${RESUME_ID}/analyze`)
      .set("Authorization", `Bearer ${token}`);
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.data.status).toBe("COMPLETED");
    expect(prisma.resumeAnalysis.upsert).toHaveBeenCalledTimes(2);
    expect(prisma.resumeAnalysis.upsert).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ where: { resumeId: RESUME_ID } })
    );
  });

  it("deduplicates concurrent analysis requests for the same resume", async () => {
    let resolveParse!: (val: typeof SAMPLE_PARSED) => void;
    const parsePromise = new Promise<typeof SAMPLE_PARSED>((resolve) => {
      resolveParse = resolve;
    });
    const parseMock = vi.fn().mockReturnValue(parsePromise);
    setResumeParserProviderForTest({ parseResumeText: parseMock });

    mockFn(extractResumeTextFromStorage).mockResolvedValue("Alice TypeScript React Docker");
    mockFn(prisma.candidateProfile.findUnique).mockResolvedValue({ id: CAND_A_PROFILE });
    mockFn(prisma.resume.findUnique).mockResolvedValue({
      id: RESUME_ID,
      candidateId: CAND_A_PROFILE,
      fileName: "alice.pdf",
      fileUrl: "/uploads/resumes/alice.pdf",
      analysis: null,
    });
    mockFn(prisma.resumeAnalysis.upsert).mockResolvedValue({ id: "an-1", status: "PENDING" });
    mockFn(prisma.resumeAnalysis.update).mockResolvedValue({
      id: "an-1",
      resumeId: RESUME_ID,
      status: "COMPLETED",
      parsedData: SAMPLE_PARSED,
      errorMessage: null,
      analyzedAt: new Date(),
      confirmedAt: null,
    });
    mockFn(prisma.skill.findMany).mockResolvedValue([]);
    mockFn(prisma.candidateSkill.findMany).mockResolvedValue([]);

    const token = generateAccessToken(CAND_A_USER, "CANDIDATE");
    const bothRequests = Promise.all([
      request(app)
        .post(`/api/candidates/me/resumes/${RESUME_ID}/analyze`)
        .set("Authorization", `Bearer ${token}`),
      request(app)
        .post(`/api/candidates/me/resumes/${RESUME_ID}/analyze`)
        .set("Authorization", `Bearer ${token}`),
    ]);

    // Let both concurrent requests reach the in-flight provider call, then resolve once
    await new Promise((r) => setTimeout(r, 50));
    resolveParse(SAMPLE_PARSED);

    const [res1, res2] = await bothRequests;
    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);
    expect(parseMock).toHaveBeenCalledTimes(1);
  });
});
