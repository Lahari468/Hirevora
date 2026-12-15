import { describe, it, expect, vi } from "vitest";
import bcrypt from "bcrypt";
import { PrismaClient } from "@prisma/client";
import { runDemoSeed } from "./demoSeed.js";

function createInMemoryPrismaMock() {
  let idSeq = 1;
  const nextId = () => `00000000-0000-4000-8000-${String(idSeq++).padStart(12, "0")}`;

  const users: Array<Record<string, unknown>> = [];
  const companies: Array<Record<string, unknown>> = [];
  const skills: Array<Record<string, unknown>> = [];
  const recruiterProfiles: Array<Record<string, unknown>> = [];
  const candidateProfiles: Array<Record<string, unknown>> = [];
  const candidateSkills: Array<Record<string, unknown>> = [];
  const jobs: Array<Record<string, unknown>> = [];
  const jobSkills: Array<Record<string, unknown>> = [];
  const applications: Array<Record<string, unknown>> = [];
  const statusHistory: Array<Record<string, unknown>> = [];
  const savedJobs: Array<Record<string, unknown>> = [];
  const interviews: Array<Record<string, unknown>> = [];
  const offers: Array<Record<string, unknown>> = [];
  const notifications: Array<Record<string, unknown>> = [];
  const auditLogs: Array<Record<string, unknown>> = [];

  const mock = {
    user: {
      findUnique: vi.fn(async ({ where, include }: { where: { email?: string }; include?: { candidateProfile?: boolean } }) => {
        const u = users.find((x) => x.email === where.email) ?? null;
        if (!u) return null;
        if (include?.candidateProfile) {
          return { ...u, candidateProfile: candidateProfiles.find((p) => p.userId === u.id) ?? null };
        }
        return u;
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId(), ...data };
        users.push(row);
        return row;
      }),
      deleteMany: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    company: {
      findFirst: vi.fn(async ({ where }: { where: { name: string; website?: string } }) =>
        companies.find((c) => c.name === where.name && c.website === where.website) ?? null
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId(), ...data };
        companies.push(row);
        return row;
      }),
    },
    skill: {
      findFirst: vi.fn(async ({ where }: { where: { name: { equals: string } } }) =>
        skills.find((s) => String(s.name).toLowerCase() === where.name.equals.toLowerCase()) ?? null
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId(), ...data };
        skills.push(row);
        return row;
      }),
    },
    recruiterProfile: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId(), ...data };
        recruiterProfiles.push(row);
        return row;
      }),
    },
    candidateProfile: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId(), ...data };
        candidateProfiles.push(row);
        return row;
      }),
    },
    candidateSkill: {
      findFirst: vi.fn(async ({ where }: { where: { candidateId: string; skillId: string } }) =>
        candidateSkills.find((cs) => cs.candidateId === where.candidateId && cs.skillId === where.skillId) ?? null
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId(), ...data };
        candidateSkills.push(row);
        return row;
      }),
    },
    job: {
      findFirst: vi.fn(async ({ where }: { where: { title: string; companyId: string; recruiterId: string } }) =>
        jobs.find((j) => j.title === where.title && j.companyId === where.companyId && j.recruiterId === where.recruiterId) ?? null
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId(), ...data };
        jobs.push(row);
        return row;
      }),
    },
    jobSkill: {
      findFirst: vi.fn(async ({ where }: { where: { jobId: string; skillId: string } }) =>
        jobSkills.find((js) => js.jobId === where.jobId && js.skillId === where.skillId) ?? null
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId(), ...data };
        jobSkills.push(row);
        return row;
      }),
    },
    application: {
      findUnique: vi.fn(async ({ where }: { where: { candidateId_jobId: { candidateId: string; jobId: string } } }) =>
        applications.find(
          (a) => a.candidateId === where.candidateId_jobId.candidateId && a.jobId === where.candidateId_jobId.jobId
        ) ?? null
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId(), ...data };
        applications.push(row);
        return row;
      }),
    },
    applicationStatusHistory: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId(), ...data };
        statusHistory.push(row);
        return row;
      }),
    },
    savedJob: {
      findFirst: vi.fn(async ({ where }: { where: { candidateId: string; jobId: string } }) =>
        savedJobs.find((s) => s.candidateId === where.candidateId && s.jobId === where.jobId) ?? null
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId(), ...data };
        savedJobs.push(row);
        return row;
      }),
    },
    interview: {
      findFirst: vi.fn(async ({ where }: { where: { applicationId: string } }) =>
        interviews.find((i) => i.applicationId === where.applicationId) ?? null
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId(), ...data };
        interviews.push(row);
        return row;
      }),
    },
    offer: {
      findUnique: vi.fn(async ({ where }: { where: { applicationId: string } }) =>
        offers.find((o) => o.applicationId === where.applicationId) ?? null
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId(), ...data };
        offers.push(row);
        return row;
      }),
    },
    notification: {
      findFirst: vi.fn(async ({ where }: { where: { userId: string; title: string } }) =>
        notifications.find((n) => n.userId === where.userId && n.title === where.title) ?? null
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId(), ...data };
        notifications.push(row);
        return row;
      }),
    },
    auditLog: {
      findFirst: vi.fn(async ({ where }: { where: { entityType: string; entityId: string; action: string } }) =>
        auditLogs.find(
          (l) => l.entityType === where.entityType && l.entityId === where.entityId && l.action === where.action
        ) ?? null
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId(), ...data };
        auditLogs.push(row);
        return row;
      }),
    },
  };

  return {
    prisma: mock as unknown as PrismaClient,
    mock,
    store: {
      users,
      companies,
      skills,
      jobs,
      jobSkills,
      applications,
      statusHistory,
      savedJobs,
      interviews,
      offers,
      notifications,
      auditLogs,
    },
  };
}

describe("demoSeed", () => {
  it("refuses to run in production or when ENABLE_DEMO_SEED is not true", async () => {
    const { prisma } = createInMemoryPrismaMock();

    await expect(
      runDemoSeed(prisma, {
        nodeEnv: "production",
        enableDemoSeed: true,
        demoPassword: "SafeDemoPassword123!",
      })
    ).rejects.toThrow(/production/i);

    await expect(
      runDemoSeed(prisma, {
        nodeEnv: "development",
        enableDemoSeed: false,
        demoPassword: "SafeDemoPassword123!",
      })
    ).rejects.toThrow(/disabled/i);

    await expect(
      runDemoSeed(prisma, {
        nodeEnv: "development",
        enableDemoSeed: true,
        demoPassword: "short",
      })
    ).rejects.toThrow(/DEMO_SEED_PASSWORD/);
  });

  it("creates coherent demo records idempotently, hashes passwords, and respects enableDemoAdmin", async () => {
    const { prisma, mock, store } = createInMemoryPrismaMock();

    // Seed an existing real user that must never be modified or deleted
    store.users.push({
      id: "real-user-1",
      name: "Real User",
      email: "real@example.com",
      role: "CANDIDATE",
      passwordHash: "existing-hash",
      isActive: true,
    });
    store.companies.push({
      id: "real-company-1",
      name: "Apex Cloud Systems",
      website: "https://apexcloud.example",
    });
    store.jobs.push({
      id: "real-job-1",
      title: "Senior Full Stack Engineer",
      companyId: "real-company-1",
      recruiterId: "real-recruiter-1",
      status: "OPEN",
    });

    const first = await runDemoSeed(prisma, {
      nodeEnv: "development",
      enableDemoSeed: true,
      enableDemoAdmin: false,
      demoPassword: "SafeDemoPassword123!",
    });

    expect(first.adminCreated).toBe(false);
    expect(first.candidatesCreated).toBe(22);
    expect(first.recruitersCreated).toBe(9);
    expect(first.companiesCreated).toBe(9);
    expect(first.jobsCreated).toBe(32);
    expect(first.applicationsCreated).toBe(84);
    expect(first.savedJobsCreated).toBe(6);
    expect(first.interviewsCreated).toBeGreaterThan(0);
    expect(first.offersCreated).toBeGreaterThan(0);

    // Real user preserved untouched
    expect(mock.user.deleteMany).not.toHaveBeenCalled();
    expect(mock.user.update).not.toHaveBeenCalled();
    expect(mock.user.delete).not.toHaveBeenCalled();
    expect(store.users.find((u) => u.email === "real@example.com")?.passwordHash).toBe("existing-hash");
    expect(store.companies.find((c) => c.id === "real-company-1")?.website).toBe(
      "https://apexcloud.example"
    );
    expect(store.jobs.find((j) => j.id === "real-job-1")?.recruiterId).toBe(
      "real-recruiter-1"
    );
    expect(store.applications.some((app) => app.jobId === "real-job-1")).toBe(false);

    // Password is bcrypt hashed, never plaintext
    const demoCand = store.users.find((u) => u.email === "candidate1@hirevora.demo");
    expect(demoCand?.passwordHash).not.toBe("SafeDemoPassword123!");
    expect(await bcrypt.compare("SafeDemoPassword123!", String(demoCand?.passwordHash))).toBe(true);

    // Jobs span OPEN, DRAFT, and CLOSED
    const statuses = new Set(store.jobs.map((j) => j.status));
    expect(statuses).toEqual(new Set(["OPEN", "DRAFT", "CLOSED"]));

    // Second run with enableDemoAdmin=true is idempotent for existing demo records and only adds admin
    const second = await runDemoSeed(prisma, {
      nodeEnv: "development",
      enableDemoSeed: true,
      enableDemoAdmin: true,
      demoPassword: "SafeDemoPassword123!",
    });

    expect(second.adminCreated).toBe(true);
    expect(second.candidatesCreated).toBe(0);
    expect(second.recruitersCreated).toBe(0);
    expect(second.companiesCreated).toBe(0);
    expect(second.jobsCreated).toBe(0);
    expect(second.applicationsCreated).toBe(0);
    expect(second.interviewsCreated).toBe(0);
    expect(second.offersCreated).toBe(0);
  });
});
