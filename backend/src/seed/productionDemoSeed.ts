import { createHash } from "node:crypto";
import bcrypt from "bcrypt";
import { ApplicationStatus, AuditAction, Prisma, PrismaClient } from "@prisma/client";
import {
  DEMO_CANDIDATES,
  DEMO_COMPANIES,
  DEMO_JOBS,
  DEMO_RECRUITERS,
  formatDemoJobDescription,
  getCandidateProfileExtras,
} from "./demoSeed.js";
import {
  PRIMARY_DEMO_CANDIDATE_RESUME_LINES,
  buildDemoResumePdfBuffer,
} from "./demoResumePdf.js";

export type ResumeStorageSaver = (
  resumeId: string,
  buffer: Buffer,
  fileName: string
) => Promise<string>;

export interface ProductionDemoSeedOptions {
  nodeEnv?: string;
  enabled?: boolean;
  confirmation?: boolean;
  namespace?: string;
  password?: string;
  saveResumeFile?: ResumeStorageSaver;
}

export interface ProductionDemoSeedSummary {
  namespace: string;
  created: Record<string, number>;
  existing: Record<string, number>;
  skipped: Record<string, number>;
}

const BCRYPT_ROUNDS = 12;
const STATUS_PLAN: ApplicationStatus[] = [
  "APPLIED", "SCREENING", "SHORTLISTED", "INTERVIEW", "OFFER", "HIRED", "REJECTED",
];
const NAMESPACE_PATTERN = /^hirevora-public-demo-[a-z0-9-]{1,32}$/;

function daysAgo(days: number): Date {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date;
}

function daysFromNow(days: number): Date {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date;
}

export function deterministicDemoId(namespace: string, kind: string, key: string): string {
  const bytes = createHash("sha256").update(`${namespace}\0${kind}\0${key}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function assertSeedEnabled(options: ProductionDemoSeedOptions): asserts options is ProductionDemoSeedOptions & {
  namespace: string;
  password: string;
} {
  if (options.nodeEnv !== "production") {
    throw new Error("Production demo seeding requires NODE_ENV=production.");
  }
  if (!options.enabled || !options.confirmation) {
    throw new Error("Set both production demo-seed confirmation flags to true.");
  }
  if (!options.namespace || !NAMESPACE_PATTERN.test(options.namespace)) {
    throw new Error("DEMO_DATA_NAMESPACE must use the hirevora-public-demo-<stable-name> format.");
  }
  if (!options.password || options.password.length < 32) {
    throw new Error("PRODUCTION_DEMO_PASSWORD must be at least 32 characters.");
  }
}

type CoreRow = { id: string; demoNamespace: string | null };
type CoreDelegate = {
  findMany(args: unknown): Promise<CoreRow[]>;
  createMany(args: unknown): Promise<{ count: number }>;
};

async function insertNamespacedRows(
  delegate: CoreDelegate,
  rows: Array<Record<string, unknown>>,
  label: string,
  namespace: string
): Promise<{ created: number; existing: number }> {
  const ids = rows.map((row) => String(row.id));
  const before = await delegate.findMany({
    where: { id: { in: ids } },
    select: { id: true, demoNamespace: true },
  });
  if (before.some((row) => row.demoNamespace !== namespace)) {
    throw new Error(`A deterministic ${label} identifier is already owned by a non-demo record.`);
  }

  const result = await delegate.createMany({ data: rows, skipDuplicates: true });
  const stored = await delegate.findMany({
    where: { id: { in: ids } },
    select: { id: true, demoNamespace: true },
  });
  if (stored.length !== rows.length || stored.some((row) => row.demoNamespace !== namespace)) {
    throw new Error(`Could not verify every namespaced ${label} after insertion.`);
  }
  return { created: result.count, existing: rows.length - result.count };
}

function addCount(
  summary: ProductionDemoSeedSummary,
  model: string,
  counts: { created: number; existing: number }
): void {
  summary.created[model] = counts.created;
  summary.existing[model] = counts.existing;
}

/**
 * Additive, namespaced production demo seed. All writes run in one transaction;
 * this function never updates or deletes existing rows.
 */
export async function runProductionDemoSeed(
  prisma: PrismaClient,
  options: ProductionDemoSeedOptions
): Promise<ProductionDemoSeedSummary> {
  assertSeedEnabled(options);
  const { namespace, password } = options;
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const tag = namespace.slice("hirevora-public-demo-".length);
  const summary: ProductionDemoSeedSummary = {
    namespace,
    created: {},
    existing: {},
    skipped: { adminAccounts: 1, embeddings: 1 },
  };

  return prisma.$transaction(async (tx) => {
    // Serialize reruns for this namespace. A concurrent invocation waits, then
    // observes and verifies the complete first run.
    await tx.$queryRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${namespace}))::text`);

    const companies = DEMO_COMPANIES.map((company) => ({
      id: deterministicDemoId(namespace, "company", company.name),
      demoNamespace: namespace,
      ...company,
      name: company.name,
    }));
    const companyCounts = await insertNamespacedRows(
      tx.company as unknown as CoreDelegate,
      companies,
      "company",
      namespace
    );
    if (companyCounts.existing > 0) {
      for (const company of companies) {
        await tx.company.updateMany({
          where: { id: company.id, demoNamespace: namespace },
          data: {
            name: company.name,
            description: company.description,
            website: company.website,
            location: company.location,
          },
        });
      }
    }
    addCount(summary, "companies", companyCounts);
    const companyIds = new Map(companies.map((company, index) => [DEMO_COMPANIES[index].name, company.id]));

    const candidateUsers = DEMO_CANDIDATES.map((candidate, index) => ({
      id: deterministicDemoId(namespace, "user-candidate", String(index + 1)),
      demoNamespace: namespace,
      name: candidate.name,
      email: `demo-candidate-${index + 1}+${tag}@hirevora.demo`,
      passwordHash,
      role: "CANDIDATE" as const,
      isActive: true,
    }));
    const recruiterUsers = DEMO_RECRUITERS.map((recruiter, index) => ({
      id: deterministicDemoId(namespace, "user-recruiter", String(index + 1)),
      demoNamespace: namespace,
      name: recruiter.name,
      email: `demo-recruiter-${index + 1}+${tag}@hirevora.demo`,
      passwordHash,
      role: "RECRUITER" as const,
      isActive: true,
    }));
    const allUsers = [...candidateUsers, ...recruiterUsers];
    const usersByEmail = await tx.user.findMany({
      where: { email: { in: allUsers.map((user) => user.email) } },
      select: { id: true, email: true, role: true, demoNamespace: true },
    });
    if (usersByEmail.some((user) => {
      const expected = allUsers.find((candidate) => candidate.email === user.email);
      return !expected || expected.id !== user.id || user.demoNamespace !== namespace || expected.role !== user.role;
    })) {
      throw new Error("A reserved demo email is already used by a non-matching account.");
    }
    const userCounts = await insertNamespacedRows(
      tx.user as unknown as CoreDelegate,
      allUsers,
      "user",
      namespace
    );
    if (userCounts.existing > 0) {
      for (const user of allUsers) {
        await tx.user.updateMany({
          where: { id: user.id, demoNamespace: namespace },
          data: { name: user.name },
        });
      }
    }
    addCount(summary, "users", userCounts);

    const candidateProfiles = DEMO_CANDIDATES.map((candidate, index) => {
      const extras = getCandidateProfileExtras(candidate, index);
      return {
        id: deterministicDemoId(namespace, "candidate-profile", String(index + 1)),
        userId: candidateUsers[index].id,
        headline: candidate.headline,
        bio: candidate.bio,
        location: candidate.location,
        experienceYears: candidate.experienceYears,
        education: candidate.education,
        phone: extras.phone,
        linkedinUrl: extras.linkedinUrl,
        githubUrl: extras.githubUrl,
      };
    });
    const profileCounts = await tx.candidateProfile.createMany({
      data: candidateProfiles,
      skipDuplicates: true,
    });
    if (candidateProfiles.length - profileCounts.count > 0) {
      for (const profile of candidateProfiles) {
        await tx.candidateProfile.updateMany({
          where: { id: profile.id, user: { demoNamespace: namespace } },
          data: {
            headline: profile.headline,
            bio: profile.bio,
            location: profile.location,
            experienceYears: profile.experienceYears,
            education: profile.education,
            phone: profile.phone,
            linkedinUrl: profile.linkedinUrl,
            githubUrl: profile.githubUrl,
          },
        });
      }
    }
    summary.created.candidateProfiles = profileCounts.count;
    summary.existing.candidateProfiles = candidateProfiles.length - profileCounts.count;

    const recruiterProfiles = DEMO_RECRUITERS.map((recruiter, index) => ({
      id: deterministicDemoId(namespace, "recruiter-profile", String(index + 1)),
      userId: recruiterUsers[index].id,
      companyId: companyIds.get(recruiter.companyName)!,
      jobTitle: recruiter.jobTitle,
    }));
    const recruiterProfileCounts = await tx.recruiterProfile.createMany({
      data: recruiterProfiles,
      skipDuplicates: true,
    });
    summary.created.recruiterProfiles = recruiterProfileCounts.count;
    summary.existing.recruiterProfiles = recruiterProfiles.length - recruiterProfileCounts.count;

    const skillIds = new Map<string, string>();
    const allSkillNames = new Set([
      ...DEMO_CANDIDATES.flatMap((candidate) => candidate.skills),
      ...DEMO_JOBS.flatMap((job) => [...job.requiredSkills, ...job.preferredSkills]),
    ]);
    for (const name of allSkillNames) {
      const existing = await tx.skill.findFirst({
        where: { name: { equals: name, mode: "insensitive" } },
        select: { id: true },
      });
      if (existing) {
        skillIds.set(name.toLowerCase(), existing.id);
      } else {
        const skill = await tx.skill.create({ data: { name } });
        skillIds.set(name.toLowerCase(), skill.id);
      }
    }

    const candidateSkillRows = DEMO_CANDIDATES.flatMap((candidate, index) =>
      candidate.skills.map((skillName) => ({
        id: deterministicDemoId(namespace, "candidate-skill", `${index + 1}:${skillName.toLowerCase()}`),
        candidateId: candidateProfiles[index].id,
        skillId: skillIds.get(skillName.toLowerCase())!,
        isVerified: false,
      }))
    );
    const candidateSkillCounts = await tx.candidateSkill.createMany({
      data: candidateSkillRows,
      skipDuplicates: true,
    });
    summary.created.candidateSkills = candidateSkillCounts.count;
    summary.existing.candidateSkills = candidateSkillRows.length - candidateSkillCounts.count;

    const recruiterIdByEmail = new Map(
      DEMO_RECRUITERS.map((recruiter, index) => [recruiter.email, recruiterUsers[index].id])
    );
    const jobRows = DEMO_JOBS.map((job, index) => ({
      id: deterministicDemoId(namespace, "job", String(index + 1)),
      demoNamespace: namespace,
      companyId: companyIds.get(job.companyName)!,
      recruiterId: recruiterIdByEmail.get(job.recruiterEmail)!,
      title: job.title,
      description: formatDemoJobDescription(job),
      location: job.location,
      employmentType: job.employmentType,
      status: job.status,
      experienceMin: job.experienceMin,
      experienceMax: job.experienceMax,
      salaryMin: job.salaryMin,
      salaryMax: job.salaryMax,
      createdAt: daysAgo(job.daysAgoCreated),
    }));
    const jobCounts = await insertNamespacedRows(
      tx.job as unknown as CoreDelegate,
      jobRows,
      "job",
      namespace
    );
    if (jobCounts.existing > 0) {
      for (const job of jobRows) {
        await tx.job.updateMany({
          where: { id: job.id, demoNamespace: namespace },
          data: {
            title: job.title,
            description: job.description,
            location: job.location,
            employmentType: job.employmentType,
            status: job.status,
            experienceMin: job.experienceMin,
            experienceMax: job.experienceMax,
            salaryMin: job.salaryMin,
            salaryMax: job.salaryMax,
          },
        });
      }
    }
    addCount(summary, "jobs", jobCounts);

    const jobSkillRows = DEMO_JOBS.flatMap((job, index) => {
      const jobId = jobRows[index].id;
      return [
        ...job.requiredSkills.map((name) => ({
          id: deterministicDemoId(namespace, "job-skill", `${index + 1}:${name.toLowerCase()}`),
          jobId,
          skillId: skillIds.get(name.toLowerCase())!,
          isRequired: true,
        })),
        ...job.preferredSkills.filter((name) => !job.requiredSkills.some((req) => req.toLowerCase() === name.toLowerCase())).map((name) => ({
          id: deterministicDemoId(namespace, "job-skill", `${index + 1}:${name.toLowerCase()}`),
          jobId,
          skillId: skillIds.get(name.toLowerCase())!,
          isRequired: false,
        })),
      ];
    });
    const jobSkillCounts = await tx.jobSkill.createMany({ data: jobSkillRows, skipDuplicates: true });
    summary.created.jobSkills = jobSkillCounts.count;
    summary.existing.jobSkills = jobSkillRows.length - jobSkillCounts.count;

    const openJobs = jobRows.filter((job) => job.status === "OPEN");
    const applicationRows = Array.from({ length: 84 }, (_, index) => {
      const candidateIndex = index % candidateProfiles.length;
      const round = Math.floor(index / candidateProfiles.length);
      const job = openJobs[(index + round) % openJobs.length];
      return {
        id: deterministicDemoId(namespace, "application", String(index + 1)),
        demoNamespace: namespace,
        candidateId: candidateProfiles[candidateIndex].id,
        jobId: job.id,
        coverLetter: `Excited to apply for the ${job.title} role and contribute to the engineering team.`,
        status: STATUS_PLAN[(index + round) % STATUS_PLAN.length],
        appliedAt: daysAgo(1 + (index % 28)),
      };
    });
    const pairs = await tx.application.findMany({
      where: { OR: applicationRows.map(({ candidateId, jobId }) => ({ candidateId, jobId })) },
      select: { id: true, candidateId: true, jobId: true, demoNamespace: true },
    });
    if (pairs.some((app) => {
      const expected = applicationRows.find((row) => row.candidateId === app.candidateId && row.jobId === app.jobId);
      return !expected || expected.id !== app.id || app.demoNamespace !== namespace;
    })) {
      throw new Error("A deterministic demo application pair is already occupied by a different record.");
    }
    const applicationCounts = await insertNamespacedRows(
      tx.application as unknown as CoreDelegate,
      applicationRows,
      "application",
      namespace
    );
    if (applicationCounts.existing > 0) {
      for (const app of applicationRows) {
        await tx.application.updateMany({
          where: { id: app.id, demoNamespace: namespace },
          data: { coverLetter: app.coverLetter },
        });
      }
    }
    addCount(summary, "applications", applicationCounts);

    const historyRows = applicationRows.flatMap((application, index) => {
      const rows: Array<{
        id: string;
        applicationId: string;
        oldStatus: ApplicationStatus | null;
        newStatus: ApplicationStatus;
        changedBy: string;
        comment: string;
        changedAt: Date;
      }> = [{
        id: deterministicDemoId(namespace, "application-history", `${index + 1}:applied`),
        applicationId: application.id,
        oldStatus: null,
        newStatus: "APPLIED" as const,
        changedBy: candidateUsers[index % candidateUsers.length].id,
        comment: "Demo application submitted.",
        changedAt: application.appliedAt,
      }];
      if (application.status !== "APPLIED") {
        rows.push({
          id: deterministicDemoId(namespace, "application-history", `${index + 1}:stage`),
          applicationId: application.id,
          oldStatus: "APPLIED" as const,
          newStatus: application.status,
          changedBy: jobRows.find((job) => job.id === application.jobId)!.recruiterId,
          comment: `Demo application moved to ${application.status}.`,
          changedAt: daysAgo(Math.max(0, (index % 18) - 1)),
        });
      }
      return rows;
    });
    const historyCounts = await tx.applicationStatusHistory.createMany({ data: historyRows, skipDuplicates: true });
    summary.created.applicationHistory = historyCounts.count;
    summary.existing.applicationHistory = historyRows.length - historyCounts.count;

    const savedJobRows = Array.from({ length: 18 }, (_, index) => ({
      id: deterministicDemoId(namespace, "saved-job", String(index + 1)),
      candidateId: candidateProfiles[index < 3 ? 0 : index % candidateProfiles.length].id,
      jobId: openJobs[(index + 5) % openJobs.length].id,
    }));
    const savedCounts = await tx.savedJob.createMany({ data: savedJobRows, skipDuplicates: true });
    summary.created.savedJobs = savedCounts.count;
    summary.existing.savedJobs = savedJobRows.length - savedCounts.count;

    const interviewApps = applicationRows
      .map((application, index) => ({ application, index }))
      .filter(({ application }) => ["INTERVIEW", "OFFER", "HIRED"].includes(application.status));
    const interviewRows = interviewApps.map(({ application, index }, offset) => {
      const recruiterId = jobRows.find((job) => job.id === application.jobId)!.recruiterId;
      const status = (["SCHEDULED", "COMPLETED", "CANCELLED"] as const)[offset % 3];
      return {
        id: deterministicDemoId(namespace, "interview", String(index + 1)),
        applicationId: application.id,
        scheduledBy: recruiterId,
        interviewType: (["TECHNICAL", "VIDEO", "HR", "ONSITE"] as const)[offset % 4],
        scheduledAt: status === "COMPLETED" ? daysAgo(2 + offset) : daysFromNow(2 + offset),
        duration: 45,
        meetingLink: `https://meet.hirevora.demo/demo-${index + 1}`,
        status,
        feedback: status === "COMPLETED" ? "Demo feedback: strong collaboration and technical reasoning." : null,
      };
    });
    const interviewCounts = await tx.interview.createMany({ data: interviewRows, skipDuplicates: true });
    summary.created.interviews = interviewCounts.count;
    summary.existing.interviews = interviewRows.length - interviewCounts.count;

    const offerApps = applicationRows
      .map((application, index) => ({ application, index }))
      .filter(({ application }) => application.status === "OFFER" || application.status === "HIRED");
    const offerRows = offerApps.map(({ application, index }, offset) => {
      const recruiterId = jobRows.find((job) => job.id === application.jobId)!.recruiterId;
      const status = application.status === "HIRED" ? "ACCEPTED" : (["PENDING", "ACCEPTED", "REJECTED", "WITHDRAWN"] as const)[offset % 4];
      return {
        id: deterministicDemoId(namespace, "offer", String(index + 1)),
        applicationId: application.id,
        createdBy: recruiterId,
        salary: 140000 + offset * 5000,
        startDate: daysFromNow(21 + offset * 3),
        expiryDate: daysFromNow(7 + offset * 2),
        notes: `Compensation offer for ${jobRows.find((job) => job.id === application.jobId)!.title}.`,
        status,
        acceptedAt: status === "ACCEPTED" ? daysAgo(1) : null,
        rejectedAt: status === "REJECTED" ? daysAgo(1) : null,
      };
    });
    const offerCounts = await tx.offer.createMany({ data: offerRows, skipDuplicates: true });
    if (offerRows.length - offerCounts.count > 0) {
      for (const offer of offerRows) {
        await tx.offer.updateMany({
          where: { id: offer.id, application: { demoNamespace: namespace } },
          data: { notes: offer.notes },
        });
      }
    }
    summary.created.offers = offerCounts.count;
    summary.existing.offers = offerRows.length - offerCounts.count;

    const notificationRows = candidateUsers.slice(0, 14).map((user, index) => ({
      id: deterministicDemoId(namespace, "notification", String(index + 1)),
      userId: user.id,
      type: "APPLICATION_STATUS_CHANGED" as const,
      title: `Application update ${index + 1}`,
      message: "Your application status has been updated.",
      isRead: index % 2 === 0,
    }));
    const notificationCounts = await tx.notification.createMany({ data: notificationRows, skipDuplicates: true });
    if (notificationRows.length - notificationCounts.count > 0) {
      for (const notif of notificationRows) {
        await tx.notification.updateMany({
          where: { id: notif.id, user: { demoNamespace: namespace } },
          data: { title: notif.title, message: notif.message },
        });
      }
    }
    summary.created.notifications = notificationCounts.count;
    summary.existing.notifications = notificationRows.length - notificationCounts.count;

    const messagingApps = applicationRows
      .filter((application) => application.status === "INTERVIEW" || application.status === "OFFER")
      .slice(0, 12);
    const conversationRows = messagingApps.map((application, index) => ({
      id: deterministicDemoId(namespace, "conversation", String(index + 1)),
      applicationId: application.id,
    }));
    const conversationCounts = await tx.conversation.createMany({ data: conversationRows, skipDuplicates: true });
    summary.created.conversations = conversationCounts.count;
    summary.existing.conversations = conversationRows.length - conversationCounts.count;

    const messageRows = messagingApps.flatMap((application, index) => {
      const conversationId = conversationRows[index].id;
      const job = jobRows.find((j) => j.id === application.jobId)!;
      const candidateIndex = candidateProfiles.findIndex((p) => p.id === application.candidateId);
      const candidateUserId = candidateUsers[candidateIndex >= 0 ? candidateIndex : 0].id;
      return [
        {
          id: deterministicDemoId(namespace, "message", `${index + 1}:recruiter`),
          conversationId,
          senderId: job.recruiterId,
          content: `Hi! Thanks for applying to ${job.title}. Would you be available to connect this week?`,
          isRead: true,
          createdAt: daysAgo(3),
        },
        {
          id: deterministicDemoId(namespace, "message", `${index + 1}:candidate`),
          conversationId,
          senderId: candidateUserId,
          content: "Thank you! I am available any afternoon this week and look forward to speaking with you.",
          isRead: index % 2 === 0,
          createdAt: daysAgo(2),
        },
      ];
    });
    const messageCounts = await tx.message.createMany({ data: messageRows, skipDuplicates: true });
    if (messageRows.length - messageCounts.count > 0) {
      for (const msg of messageRows) {
        await tx.message.updateMany({
          where: { id: msg.id, sender: { demoNamespace: namespace } },
          data: { content: msg.content },
        });
      }
    }
    summary.created.messages = messageCounts.count;
    summary.existing.messages = messageRows.length - messageCounts.count;

    // Optional synthetic PDF resume for the primary demo candidate (stored via private StorageProvider; no fabricated ResumeAnalysis)
    let resumeSaver = options.saveResumeFile;
    if (!resumeSaver && process.env.STORAGE_PROVIDER === "s3") {
      const { saveResumeFile } = await import("../utils/fileStorage.js");
      resumeSaver = saveResumeFile;
    }

    const primaryResumeId = deterministicDemoId(namespace, "resume", "1");
    const primaryResumeFileName = "Aarav_Mehta_Resume.pdf";
    const existingResumes = await tx.resume.findMany({
      where: { id: { in: [primaryResumeId] } },
      select: { id: true, fileUrl: true },
    });
    if (existingResumes.length > 0) {
      summary.created.resumes = 0;
      summary.existing.resumes = 1;
    } else if (resumeSaver) {
      const pdfBuffer = buildDemoResumePdfBuffer(PRIMARY_DEMO_CANDIDATE_RESUME_LINES);
      const fileUrl = await resumeSaver(primaryResumeId, pdfBuffer, primaryResumeFileName);
      await tx.resume.createMany({
        data: [
          {
            id: primaryResumeId,
            candidateId: candidateProfiles[0].id,
            fileName: primaryResumeFileName,
            fileUrl,
            cloudinaryPublicId: null,
          },
        ],
        skipDuplicates: true,
      });
      summary.created.resumes = 1;
      summary.existing.resumes = 0;
    } else {
      summary.created.resumes = 0;
      summary.existing.resumes = 0;
    }

    const auditRows = openJobs.slice(0, 10).map((job, index) => ({
      id: deterministicDemoId(namespace, "audit-log", String(index + 1)),
      userId: job.recruiterId,
      action: AuditAction.JOB_PUBLISHED,
      entityType: "JOB",
      entityId: job.id,
      metadata: { title: job.title, source: "production-demo-seed", namespace },
    }));
    const auditCounts = await tx.auditLog.createMany({ data: auditRows, skipDuplicates: true });
    summary.created.auditLogs = auditCounts.count;
    summary.existing.auditLogs = auditRows.length - auditCounts.count;

    return summary;
  }, { maxWait: 10000, timeout: 120000 });
}
