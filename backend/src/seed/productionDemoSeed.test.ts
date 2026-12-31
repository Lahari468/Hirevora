import { describe, expect, it, vi } from "vitest";
import { deterministicDemoId, runProductionDemoSeed } from "./productionDemoSeed.js";
import type { PrismaClient } from "@prisma/client";

const baseOptions = {
  nodeEnv: "production",
  enabled: true,
  confirmation: true,
  namespace: "hirevora-public-demo-v1",
  password: "a-temporary-demo-password-that-is-at-least-32-characters",
};

function createSeedClient(initialRows: Record<string, Array<Record<string, any>>> = {}) {
  const records = new Map<string, Array<Record<string, any>>>(
    Object.entries(initialRows).map(([name, rows]) => [name, rows.map((row) => ({ ...row }))])
  );
  const delegate = (name: string) => {
    const rows = records.get(name) ?? [];
    records.set(name, rows);
    return {
      findMany: vi.fn(async ({ where }: any) => {
        if (where?.id?.in) return rows.filter((row) => where.id.in.includes(row.id));
        if (where?.email?.in) return rows.filter((row) => where.email.in.includes(row.email));
        if (where?.OR) return rows.filter((row) => where.OR.some((item: any) => row.candidateId === item.candidateId && row.jobId === item.jobId));
        return rows;
      }),
      createMany: vi.fn(async ({ data }: any) => {
        let count = 0;
        for (const item of data) {
          if (!rows.some((row) => row.id === item.id)) {
            rows.push({ ...item });
            count += 1;
          }
        }
        return { count };
      }),
      findFirst: vi.fn(async ({ where }: any) => rows.find((row) => row.name?.toLowerCase() === where.name.equals.toLowerCase()) ?? null),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: `skill-${rows.length + 1}`, ...data };
        rows.push(row);
        return row;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const row of rows) {
          const matchesId = !where?.id || row.id === where.id;
          const matchesNs =
            where?.demoNamespace === undefined || row.demoNamespace === where.demoNamespace;
          if (matchesId && matchesNs) {
            Object.assign(row, data);
            count += 1;
          }
        }
        return { count };
      }),
    };
  };
  const names = [
    "company", "user", "candidateProfile", "recruiterProfile", "skill", "candidateSkill",
    "job", "jobSkill", "application", "applicationStatusHistory", "savedJob", "interview",
    "offer", "notification", "conversation", "message", "resume", "auditLog",
  ];
  const tx: Record<string, any> = Object.fromEntries(names.map((name) => [name, delegate(name)]));
  tx.$queryRaw = vi.fn(async () => []);
  const client = {
    $transaction: vi.fn(async (fn: (transaction: any) => unknown) => fn(tx)),
  };
  return { client, records };
}

describe("production demo seed safeguards", () => {
  it("requires production mode, both confirmations, a namespace, and a long password before database access", async () => {
    const transaction = vi.fn();
    const client = { $transaction: transaction } as unknown as PrismaClient;

    for (const options of [
      { ...baseOptions, nodeEnv: "development" },
      { ...baseOptions, enabled: false },
      { ...baseOptions, confirmation: false },
      { ...baseOptions, namespace: "demo" },
      { ...baseOptions, password: "short" },
    ]) {
      await expect(runProductionDemoSeed(client, options)).rejects.toThrow();
    }

    expect(transaction).not.toHaveBeenCalled();
  });

  it("generates stable, namespace-separated deterministic identifiers", () => {
    const first = deterministicDemoId(baseOptions.namespace, "user", "candidate-1");
    expect(first).toBe(deterministicDemoId(baseOptions.namespace, "user", "candidate-1"));
    expect(first).not.toBe(deterministicDemoId("hirevora-public-demo-v2", "user", "candidate-1"));
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("is idempotent and leaves existing real users and applications unchanged", async () => {
    const realUser = {
      id: "00000000-0000-4000-8000-000000000001",
      email: "real.person@example.test",
      role: "CANDIDATE",
      demoNamespace: null,
    };
    const realApplication = {
      id: "00000000-0000-4000-8000-000000000002",
      candidateId: "00000000-0000-4000-8000-000000000003",
      jobId: "00000000-0000-4000-8000-000000000004",
      demoNamespace: null,
    };
    const { client, records } = createSeedClient({ user: [realUser], application: [realApplication] });

    const saveResumeFile = vi.fn(async (id: string) => `s3://resumes/${id}.pdf`);
    const first = await runProductionDemoSeed(client as unknown as PrismaClient, {
      ...baseOptions,
      saveResumeFile,
    });
    const second = await runProductionDemoSeed(client as unknown as PrismaClient, {
      ...baseOptions,
      saveResumeFile,
    });

    expect(first.created.users).toBeGreaterThan(0);
    expect(first.created.companies).toBe(9);
    expect(first.created.jobs).toBe(32);
    expect(first.created.applications).toBe(84);
    expect(first.created.conversations).toBeGreaterThan(0);
    expect(first.created.messages).toBeGreaterThan(0);
    expect(first.created.resumes).toBe(1);
    expect(saveResumeFile).toHaveBeenCalledTimes(1);
    expect(second.created.users).toBe(0);
    expect(second.created.applications).toBe(0);
    expect(second.created.resumes).toBe(0);
    expect(second.existing.resumes).toBe(1);
    expect(second.existing.applications).toBe(84);
    expect(records.get("user")?.find((row) => row.id === realUser.id)).toEqual(realUser);
    expect(records.get("application")?.find((row) => row.id === realApplication.id)).toEqual(realApplication);
    expect(records.get("company")?.filter((row) => row.demoNamespace === baseOptions.namespace)
      .every((row) => !row.name.startsWith("Demo · "))).toBe(true);
    expect(records.get("job")?.filter((row) => row.demoNamespace === baseOptions.namespace)
      .every((row) => !row.title.startsWith("[Demo] "))).toBe(true);
  });
});
