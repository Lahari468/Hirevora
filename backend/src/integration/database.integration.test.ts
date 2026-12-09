import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createTestPrismaClient } from "../test/integrationDb.js";

const hasTestDb = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!hasTestDb)(
  "PostgreSQL Integration — constraints, ownership, and offer transactions",
  () => {
    let testPrisma: PrismaClient;
    const createdUserIds: string[] = [];
    const createdCompanyIds: string[] = [];

    beforeAll(async () => {
      testPrisma = createTestPrismaClient();
      await testPrisma.$connect();
    });

    afterAll(async () => {
      if (!testPrisma) return;
      // Delete only records created by this test run (cascades clean profiles/jobs/applications/offers).
      if (createdUserIds.length > 0) {
        await testPrisma.user.deleteMany({
          where: { id: { in: createdUserIds } },
        });
      }
      if (createdCompanyIds.length > 0) {
        await testPrisma.company.deleteMany({
          where: { id: { in: createdCompanyIds } },
        });
      }
      await testPrisma.$disconnect();
    });

    it("enforces unique email and unique (candidateId, jobId) application constraints, resume ownership, and recruiter isolation", async () => {
      const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const [candUser, recAUser, recBUser, company] = await Promise.all([
        testPrisma.user.create({
          data: {
            name: "Cand Integration",
            email: `cand-${suffix}@test.local`,
            passwordHash: "hash",
            role: "CANDIDATE",
          },
        }),
        testPrisma.user.create({
          data: {
            name: "Rec A",
            email: `reca-${suffix}@test.local`,
            passwordHash: "hash",
            role: "RECRUITER",
          },
        }),
        testPrisma.user.create({
          data: {
            name: "Rec B",
            email: `recb-${suffix}@test.local`,
            passwordHash: "hash",
            role: "RECRUITER",
          },
        }),
        testPrisma.company.create({
          data: { name: `TestCo-${suffix}` },
        }),
      ]);
      createdUserIds.push(candUser.id, recAUser.id, recBUser.id);
      createdCompanyIds.push(company.id);

      // Unique email constraint
      await expect(
        testPrisma.user.create({
          data: {
            name: "Duplicate",
            email: candUser.email,
            passwordHash: "hash",
            role: "CANDIDATE",
          },
        })
      ).rejects.toThrow();

      const [candProfile] = await Promise.all([
        testPrisma.candidateProfile.create({ data: { userId: candUser.id } }),
        testPrisma.recruiterProfile.create({
          data: { userId: recAUser.id, companyId: company.id },
        }),
        testPrisma.recruiterProfile.create({
          data: { userId: recBUser.id, companyId: company.id },
        }),
      ]);

      const [resume, jobA, jobB] = await Promise.all([
        testPrisma.resume.create({
          data: {
            candidateId: candProfile.id,
            fileName: "cv.pdf",
            fileUrl: `/uploads/resumes/${suffix}.pdf`,
          },
        }),
        testPrisma.job.create({
          data: {
            companyId: company.id,
            recruiterId: recAUser.id,
            title: "Role A",
            description: "Role A description",
            location: "Remote",
            employmentType: "FULL_TIME",
            status: "OPEN",
          },
        }),
        testPrisma.job.create({
          data: {
            companyId: company.id,
            recruiterId: recBUser.id,
            title: "Role B",
            description: "Role B description",
            location: "Remote",
            employmentType: "FULL_TIME",
            status: "OPEN",
          },
        }),
      ]);

      const appA = await testPrisma.application.create({
        data: {
          candidateId: candProfile.id,
          jobId: jobA.id,
          resumeId: resume.id,
          status: "APPLIED",
        },
      });

      // Duplicate (candidateId, jobId) rejected by Postgres unique constraint
      await expect(
        testPrisma.application.create({
          data: {
            candidateId: candProfile.id,
            jobId: jobA.id,
            resumeId: resume.id,
            status: "APPLIED",
          },
        })
      ).rejects.toThrow();

      // Services against real Postgres
      const { getCandidateResume, getRecruiterResumeAccess } = await import(
        "../services/resumeService.js"
      );
      const { listRecruiterApplications } = await import(
        "../services/recruiterDashboardService.js"
      );

      const ownResume = await getCandidateResume(resume.id, candUser.id);
      expect(ownResume.id).toBe(resume.id);

      // Recruiter A has access via appA; Recruiter B does not
      await expect(
        getRecruiterResumeAccess(resume.id, recAUser.id)
      ).resolves.toMatchObject({ id: resume.id });
      await expect(
        getRecruiterResumeAccess(resume.id, recBUser.id)
      ).rejects.toThrow("Resume not found");

      // Recruiter-wide applications isolation
      const recAApps = await listRecruiterApplications(recAUser.id, {
        page: 1,
        limit: 10,
        sort: "newest",
      });
      const recBApps = await listRecruiterApplications(recBUser.id, {
        page: 1,
        limit: 10,
        sort: "newest",
      });
      expect(recAApps.items.map((a) => a.id)).toEqual([appA.id]);
      expect(recBApps.items).toHaveLength(0);
      expect(jobB.id).toBeDefined();
    });
  }
);
