import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import request from "supertest";

vi.mock("../utils/prismaClient.js", () => ({
  prisma: {
    recruiterProfile: { findUnique: vi.fn() },
    job: { findUnique: vi.fn() },
    $transaction: vi.fn(),
  },
}));

import { prisma } from "../utils/prismaClient.js";
import { generateAccessToken } from "../utils/jwt.js";

function mockFn<T extends (...args: never[]) => unknown>(fn: T) {
  return fn as unknown as ReturnType<typeof vi.fn>;
}

const RECRUITER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const RECRUITER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const COMPANY_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const JOB_ID = "11111111-1111-4111-8111-111111111111";

describe("Phase 30.2 Task 1B — Job Skill Management & Experience Range", () => {
  let app: import("express").Application;

  beforeAll(async () => {
    const { createApp } = await import("../app.js");
    app = createApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates a job with required & preferred skills, reuses existing skills case-insensitively, and deduplicates", async () => {
    mockFn(prisma.recruiterProfile.findUnique).mockResolvedValueOnce({
      id: "rp-1",
      userId: RECRUITER_A,
      companyId: COMPANY_ID,
    });

    const txJobCreate = vi.fn().mockResolvedValue({ id: JOB_ID });
    const txSkillFindMany = vi.fn().mockResolvedValue([
      { id: "skill-ts", name: "TypeScript" },
    ]);
    const txSkillCreate = vi.fn().mockResolvedValue({ id: "skill-pg" });
    const txJobSkillDeleteMany = vi.fn().mockResolvedValue({ count: 0 });
    const txJobSkillCreateMany = vi.fn().mockResolvedValue({ count: 2 });
    const txJobFindUniqueOrThrow = vi.fn().mockResolvedValue({
      id: JOB_ID,
      title: "Full Stack Developer",
      description: "Build modern full-stack web applications with TypeScript.",
      location: "Remote",
      employmentType: "FULL_TIME",
      experienceMin: 0,
      experienceMax: 2,
      salaryMin: null,
      salaryMax: null,
      status: "DRAFT",
      companyId: COMPANY_ID,
      recruiterId: RECRUITER_A,
      createdAt: new Date(),
      company: { id: COMPANY_ID, name: "Acme" },
      recruiter: { id: RECRUITER_A, name: "Recruiter" },
      skills: [
        { isRequired: true, skill: { id: "skill-ts", name: "TypeScript" } },
        { isRequired: false, skill: { id: "skill-pg", name: "PostgreSQL" } },
      ],
    });

    mockFn(prisma.$transaction).mockImplementationOnce(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        job: { create: txJobCreate, findUniqueOrThrow: txJobFindUniqueOrThrow },
        skill: { findMany: txSkillFindMany, create: txSkillCreate },
        jobSkill: { deleteMany: txJobSkillDeleteMany, createMany: txJobSkillCreateMany },
      })
    );

    const token = generateAccessToken(RECRUITER_A, "RECRUITER");
    const res = await request(app)
      .post("/api/jobs")
      .set("Authorization", `Bearer ${token}`)
      .send({
        title: "Full Stack Developer",
        description: "Build modern full-stack web applications with TypeScript.",
        location: "Remote",
        employmentType: "FULL_TIME",
        experienceMin: 0,
        experienceMax: 2,
        requiredSkills: ["typescript", "TypeScript"],
        preferredSkills: ["PostgreSQL", "TypeScript"],
      });

    expect(res.status).toBe(201);
    expect(txSkillCreate).toHaveBeenCalledTimes(1);
    expect(txJobSkillCreateMany).toHaveBeenCalledWith({
      data: [
        { jobId: JOB_ID, skillId: "skill-ts", isRequired: true },
        { jobId: JOB_ID, skillId: "skill-pg", isRequired: false },
      ],
      skipDuplicates: true,
    });
    expect(res.body.data.requiredSkills).toEqual(["TypeScript"]);
    expect(res.body.data.preferredSkills).toEqual(["PostgreSQL"]);
  });

  it("rejects invalid experience ranges (experienceMin > experienceMax) with 400", async () => {
    const token = generateAccessToken(RECRUITER_A, "RECRUITER");
    const res = await request(app)
      .post("/api/jobs")
      .set("Authorization", `Bearer ${token}`)
      .send({
        title: "Full Stack Developer",
        description: "Build modern full-stack web applications with TypeScript.",
        location: "Remote",
        employmentType: "FULL_TIME",
        experienceMin: 5,
        experienceMax: 2,
      });

    expect(res.status).toBe(400);
  });

  it("supports backward-compatible experienceRequired", async () => {
    mockFn(prisma.recruiterProfile.findUnique).mockResolvedValueOnce({
      id: "rp-1",
      userId: RECRUITER_A,
      companyId: COMPANY_ID,
    });

    const txJobCreate = vi.fn().mockResolvedValue({ id: JOB_ID });
    const txJobFindUniqueOrThrow = vi.fn().mockResolvedValue({
      id: JOB_ID,
      title: "Backend Engineer",
      description: "Build reliable Node.js microservices and APIs.",
      location: "Remote",
      employmentType: "FULL_TIME",
      experienceMin: 3,
      experienceMax: 3,
      salaryMin: null,
      salaryMax: null,
      status: "DRAFT",
      companyId: COMPANY_ID,
      recruiterId: RECRUITER_A,
      createdAt: new Date(),
      company: { id: COMPANY_ID, name: "Acme" },
      recruiter: { id: RECRUITER_A, name: "Recruiter" },
      skills: [],
    });

    mockFn(prisma.$transaction).mockImplementationOnce(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        job: { create: txJobCreate, findUniqueOrThrow: txJobFindUniqueOrThrow },
      })
    );

    const token = generateAccessToken(RECRUITER_A, "RECRUITER");
    const res = await request(app)
      .post("/api/jobs")
      .set("Authorization", `Bearer ${token}`)
      .send({
        title: "Backend Engineer",
        description: "Build reliable Node.js microservices and APIs.",
        location: "Remote",
        employmentType: "FULL_TIME",
        experienceRequired: 3,
      });

    expect(res.status).toBe(201);
    expect(txJobCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        experienceMin: 3,
        experienceMax: 3,
      }),
    });
  });

  it("preserves existing job skills on partial update omitting skill fields and enforces ownership", async () => {
    mockFn(prisma.job.findUnique).mockResolvedValueOnce({
      id: JOB_ID,
      recruiterId: RECRUITER_A,
      status: "DRAFT",
      experienceMin: 1,
      experienceMax: 3,
      skills: [{ isRequired: true, skill: { name: "React" } }],
    });

    const otherToken = generateAccessToken(RECRUITER_B, "RECRUITER");
    const forbidden = await request(app)
      .put(`/api/jobs/${JOB_ID}`)
      .set("Authorization", `Bearer ${otherToken}`)
      .send({ title: "Updated Job Title" });
    expect(forbidden.status).toBe(404);

    mockFn(prisma.job.findUnique).mockResolvedValueOnce({
      id: JOB_ID,
      recruiterId: RECRUITER_A,
      status: "DRAFT",
      experienceMin: 1,
      experienceMax: 3,
      skills: [{ isRequired: true, skill: { name: "React" } }],
    });

    const txJobUpdate = vi.fn().mockResolvedValue({ id: JOB_ID });
    const txJobSkillDeleteMany = vi.fn();
    const txJobFindUniqueOrThrow = vi.fn().mockResolvedValue({
      id: JOB_ID,
      title: "Updated Job Title",
      description: "Build modern full-stack web applications with TypeScript.",
      location: "Remote",
      employmentType: "FULL_TIME",
      experienceMin: 1,
      experienceMax: 3,
      salaryMin: null,
      salaryMax: null,
      status: "DRAFT",
      companyId: COMPANY_ID,
      recruiterId: RECRUITER_A,
      createdAt: new Date(),
      company: { id: COMPANY_ID, name: "Acme" },
      recruiter: { id: RECRUITER_A, name: "Recruiter" },
      skills: [{ isRequired: true, skill: { id: "skill-react", name: "React" } }],
    });

    mockFn(prisma.$transaction).mockImplementationOnce(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        job: { update: txJobUpdate, findUniqueOrThrow: txJobFindUniqueOrThrow },
        jobSkill: { deleteMany: txJobSkillDeleteMany },
      })
    );

    const ownerToken = generateAccessToken(RECRUITER_A, "RECRUITER");
    const res = await request(app)
      .put(`/api/jobs/${JOB_ID}`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ title: "Updated Job Title" });

    expect(res.status).toBe(200);
    expect(txJobSkillDeleteMany).not.toHaveBeenCalled();
    expect(res.body.data.requiredSkills).toEqual(["React"]);
  });

  it("normalizes aliases, deduplicates duplicate aliases, and prioritizes required over preferred aliases on update", async () => {
    mockFn(prisma.job.findUnique).mockResolvedValueOnce({
      id: JOB_ID,
      recruiterId: RECRUITER_A,
      status: "DRAFT",
      experienceMin: 1,
      experienceMax: 3,
      skills: [],
    });

    const txJobUpdate = vi.fn().mockResolvedValue({ id: JOB_ID });
    const txJobSkillDeleteMany = vi.fn().mockResolvedValue({ count: 0 });
    const txSkillFindMany = vi.fn().mockResolvedValue([
      { id: "skill-react", name: "React" },
      { id: "skill-node", name: "Node.js" },
      { id: "skill-pg", name: "PostgreSQL" },
      { id: "skill-js", name: "JavaScript" },
    ]);
    const txSkillCreate = vi.fn();
    const txJobSkillCreateMany = vi.fn().mockResolvedValue({ count: 4 });
    const txJobFindUniqueOrThrow = vi.fn().mockResolvedValue({
      id: JOB_ID,
      title: "Full Stack Developer",
      description: "Build modern full-stack web applications with TypeScript.",
      location: "Remote",
      employmentType: "FULL_TIME",
      experienceMin: 1,
      experienceMax: 3,
      salaryMin: null,
      salaryMax: null,
      status: "DRAFT",
      companyId: COMPANY_ID,
      recruiterId: RECRUITER_A,
      createdAt: new Date(),
      company: { id: COMPANY_ID, name: "Acme" },
      recruiter: { id: RECRUITER_A, name: "Recruiter" },
      skills: [
        { isRequired: true, skill: { id: "skill-react", name: "React" } },
        { isRequired: true, skill: { id: "skill-node", name: "Node.js" } },
        { isRequired: false, skill: { id: "skill-pg", name: "PostgreSQL" } },
        { isRequired: false, skill: { id: "skill-js", name: "JavaScript" } },
      ],
    });

    mockFn(prisma.$transaction).mockImplementationOnce(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        job: { update: txJobUpdate, findUniqueOrThrow: txJobFindUniqueOrThrow },
        skill: { findMany: txSkillFindMany, create: txSkillCreate },
        jobSkill: { deleteMany: txJobSkillDeleteMany, createMany: txJobSkillCreateMany },
      })
    );

    const ownerToken = generateAccessToken(RECRUITER_A, "RECRUITER");
    const res = await request(app)
      .put(`/api/jobs/${JOB_ID}`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        requiredSkills: ["React.js", "reactjs", "node"],
        preferredSkills: ["React", "postgres", "JS"],
      });

    expect(res.status).toBe(200);
    expect(txSkillCreate).not.toHaveBeenCalled();
    expect(txJobSkillCreateMany).toHaveBeenCalledWith({
      data: [
        { jobId: JOB_ID, skillId: "skill-react", isRequired: true },
        { jobId: JOB_ID, skillId: "skill-node", isRequired: true },
        { jobId: JOB_ID, skillId: "skill-pg", isRequired: false },
        { jobId: JOB_ID, skillId: "skill-js", isRequired: false },
      ],
      skipDuplicates: true,
    });
  });
});
