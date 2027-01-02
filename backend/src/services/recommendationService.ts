import { prisma } from "../utils/prismaClient.js";
import { AuthorizationError, NotFoundError } from "../types/index.js";
import {
  ensureCandidateEmbedding,
  ensureJobEmbedding,
  getCandidateCosineSimilaritiesForJob,
  getJobCosineSimilaritiesForCandidate,
} from "./embeddingService.js";
import {
  evaluateHybridMatch,
  type HybridMatchEvaluation,
} from "./matchingService.js";
import type { RecommendationQuery } from "../validators/recommendationValidator.js";

export interface RecommendedJobItem extends HybridMatchEvaluation {
  job: {
    id: string;
    title: string;
    location: string;
    employmentType: string;
    experienceMin: number | null;
    experienceMax: number | null;
    salaryMin: number | null;
    salaryMax: number | null;
    createdAt: Date;
    company: {
      id: string;
      name: string;
      location: string | null;
      logoUrl: string | null;
    };
  };
  hasApplied: boolean;
  isSaved: boolean;
}

export interface RecommendedCandidateItem extends HybridMatchEvaluation {
  applicationId: string;
  applicationStatus: string;
  appliedAt: Date;
  candidate: {
    id: string;
    name: string;
    headline: string | null;
    location: string | null;
    experienceYears: number | null;
    education: string | null;
    confirmedSkills: string[];
  };
}

const EMBEDDING_SYNC_CONCURRENCY = 5;
const MAX_INLINE_EMBEDDING_SYNC = 10;
const INLINE_EMBEDDING_TIMEOUT_MS = 4000;

export async function syncEmbeddingsBounded<T>(
  items: T[],
  task: (item: T) => Promise<unknown>,
  options: {
    concurrency?: number;
    maxInline?: number;
    timeoutMs?: number;
  } = {}
): Promise<void> {
  if (items.length === 0) return;
  const concurrency = options.concurrency ?? EMBEDDING_SYNC_CONCURRENCY;
  const maxInline = options.maxInline ?? MAX_INLINE_EMBEDDING_SYNC;
  const timeoutMs = options.timeoutMs ?? INLINE_EMBEDDING_TIMEOUT_MS;

  const inlineItems = items.slice(0, maxInline);
  const deferredItems = items.slice(maxInline);

  const runBatch = async (batch: T[]): Promise<void> => {
    let index = 0;
    const workers = Array.from(
      { length: Math.min(concurrency, batch.length) },
      async () => {
        while (index < batch.length) {
          const current = batch[index++];
          try {
            await task(current);
          } catch {
            // Best-effort: skill + experience fallback handles missing embeddings
          }
        }
      }
    );
    await Promise.all(workers);
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    runBatch(inlineItems),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, timeoutMs);
    }),
  ]);
  if (timer) clearTimeout(timer);

  if (deferredItems.length > 0 && process.env.NODE_ENV !== "test") {
    void runBatch(deferredItems).catch(() => undefined);
  }
}

function splitJobSkills(
  skills: Array<{ isRequired?: boolean; skill: { name: string } }>
): { requiredSkills: string[]; preferredSkills: string[] } {
  const requiredSkills: string[] = [];
  const preferredSkills: string[] = [];
  for (const js of skills) {
    if (js.isRequired === false) {
      preferredSkills.push(js.skill.name);
    } else {
      requiredSkills.push(js.skill.name);
    }
  }
  return { requiredSkills, preferredSkills };
}

function compareMatchItems<
  T extends {
    matchScore: number;
    dataCompleteness: { availableComponents: number };
  }
>(a: T, b: T): number {
  const aHasEvidence = a.dataCompleteness.availableComponents > 0 ? 1 : 0;
  const bHasEvidence = b.dataCompleteness.availableComponents > 0 ? 1 : 0;
  if (bHasEvidence !== aHasEvidence) return bHasEvidence - aHasEvidence;
  if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
  return b.dataCompleteness.availableComponents - a.dataCompleteness.availableComponents;
}

export interface RecommendationServiceOptions {
  readOnly?: boolean;
}

export async function getRecommendedJobsForCandidate(
  userId: string,
  query: RecommendationQuery,
  options: RecommendationServiceOptions = {}
): Promise<{
  items: RecommendedJobItem[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}> {
  const candidate = await prisma.candidateProfile.findUnique({
    where: { userId },
    include: {
      skills: { include: { skill: { select: { name: true } } } },
      resumes: {
        orderBy: { createdAt: "desc" },
        take: 1,
        include: {
          analysis: {
            select: { status: true, parsedData: true },
          },
        },
      },
      applications: { select: { jobId: true } },
      savedJobs: { select: { jobId: true } },
    },
  });

  if (!candidate) {
    throw new NotFoundError("Candidate profile not found");
  }

  const confirmedSkills = candidate.skills.map((cs) => cs.skill.name);
  const latestAnalysis = candidate.resumes[0]?.analysis;
  const parsedResumeData =
    latestAnalysis?.status === "COMPLETED" ? latestAnalysis.parsedData : null;

  const appliedJobIds = new Set(
    candidate.applications
      .map((a) => a.jobId)
      .filter((id): id is string => Boolean(id))
  );
  const savedJobIds = new Set(candidate.savedJobs.map((s) => s.jobId));

  // Only OPEN jobs are eligible for candidate recommendations
  const openJobs = await prisma.job.findMany({
    where: { status: "OPEN" },
    include: {
      company: { select: { id: true, name: true, location: true, logoUrl: true } },
      skills: { include: { skill: { select: { name: true } } } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  if (openJobs.length === 0) {
    return {
      items: [],
      pagination: {
        total: 0,
        page: query.page,
        limit: query.limit,
        totalPages: 0,
        hasNext: false,
        hasPrev: false,
      },
    };
  }

  // Sync candidate & job embeddings only outside read-only demo sessions
  let canQuerySimilarity = Boolean(options.readOnly);
  if (!options.readOnly) {
    const candSync = await ensureCandidateEmbedding({
      candidateId: candidate.id,
      headline: candidate.headline,
      bio: candidate.bio,
      location: candidate.location,
      experienceYears: candidate.experienceYears,
      education: candidate.education,
      confirmedSkills,
      parsedResumeData,
    });

    if (candSync.status === "ready" || candSync.status === "cached") {
      canQuerySimilarity = true;
      await syncEmbeddingsBounded(openJobs, (job) => {
        const { requiredSkills, preferredSkills } = splitJobSkills(job.skills);
        return ensureJobEmbedding({
          jobId: job.id,
          title: job.title,
          description: job.description,
          location: job.location,
          employmentType: job.employmentType,
          experienceMin: job.experienceMin,
          experienceMax: job.experienceMax,
          requiredSkills,
          preferredSkills,
        });
      });
    }
  }

  let similarityMap = new Map<string, number>();
  if (canQuerySimilarity) {
    try {
      similarityMap = await getJobCosineSimilaritiesForCandidate(
        candidate.id,
        openJobs.map((j) => j.id)
      );
    } catch {
      similarityMap = new Map<string, number>();
    }
  }

  const scored: RecommendedJobItem[] = openJobs.map((job) => {
    const { requiredSkills, preferredSkills } = splitJobSkills(job.skills);
    const evaluation = evaluateHybridMatch({
      cosineSimilarity: similarityMap.get(job.id) ?? null,
      candidateConfirmedSkills: confirmedSkills,
      jobRequiredSkills: requiredSkills,
      jobPreferredSkills: preferredSkills,
      candidateExperienceYears: candidate.experienceYears,
      jobExperienceMin: job.experienceMin,
      jobExperienceMax: job.experienceMax,
    });

    return {
      ...evaluation,
      job: {
        id: job.id,
        title: job.title,
        location: job.location,
        employmentType: job.employmentType,
        experienceMin: job.experienceMin,
        experienceMax: job.experienceMax,
        salaryMin: job.salaryMin ? Number(job.salaryMin) : null,
        salaryMax: job.salaryMax ? Number(job.salaryMax) : null,
        createdAt: job.createdAt,
        company: job.company,
      },
      hasApplied: appliedJobIds.has(job.id),
      isSaved: savedJobIds.has(job.id),
    };
  });

  scored.sort((a, b) => {
    const cmp = compareMatchItems(a, b);
    if (cmp !== 0) return cmp;
    return b.job.createdAt.getTime() - a.job.createdAt.getTime();
  });

  const total = scored.length;
  const totalPages = Math.ceil(total / query.limit);
  const start = (query.page - 1) * query.limit;
  const items = scored.slice(start, start + query.limit);

  return {
    items,
    pagination: {
      total,
      page: query.page,
      limit: query.limit,
      totalPages,
      hasNext: query.page < totalPages,
      hasPrev: query.page > 1,
    },
  };
}

export async function getRecommendedCandidatesForJob(
  jobId: string,
  recruiterUserId: string,
  query: RecommendationQuery,
  options: RecommendationServiceOptions = {}
): Promise<{
  job: { id: string; title: string; status: string };
  items: RecommendedCandidateItem[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}> {
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    include: {
      skills: { include: { skill: { select: { name: true } } } },
    },
  });

  if (!job) {
    throw new NotFoundError("Job not found");
  }

  if (job.recruiterId !== recruiterUserId) {
    throw new AuthorizationError("You can only view recommendations for your own jobs");
  }

  // Strict privacy: ONLY candidates who have applied to THIS specific job
  const applications = await prisma.application.findMany({
    where: { jobId: job.id },
    include: {
      candidate: {
        select: {
          id: true,
          headline: true,
          bio: true,
          location: true,
          experienceYears: true,
          education: true,
          user: { select: { name: true } },
          skills: { include: { skill: { select: { name: true } } } },
          resumes: {
            orderBy: { createdAt: "desc" },
            take: 1,
            include: {
              analysis: {
                select: { status: true, parsedData: true },
              },
            },
          },
        },
      },
    },
    orderBy: { appliedAt: "desc" },
  });

  if (applications.length === 0) {
    return {
      job: { id: job.id, title: job.title, status: job.status },
      items: [],
      pagination: {
        total: 0,
        page: query.page,
        limit: query.limit,
        totalPages: 0,
        hasNext: false,
        hasPrev: false,
      },
    };
  }

  const { requiredSkills, preferredSkills } = splitJobSkills(job.skills);

  let canQuerySimilarity = Boolean(options.readOnly);
  if (!options.readOnly) {
    const jobSync = await ensureJobEmbedding({
      jobId: job.id,
      title: job.title,
      description: job.description,
      location: job.location,
      employmentType: job.employmentType,
      experienceMin: job.experienceMin,
      experienceMax: job.experienceMax,
      requiredSkills,
      preferredSkills,
    });

    if (jobSync.status === "ready" || jobSync.status === "cached") {
      canQuerySimilarity = true;
      await syncEmbeddingsBounded(applications, (app) => {
        const c = app.candidate;
        const latestAnalysis = c.resumes[0]?.analysis;
        return ensureCandidateEmbedding({
          candidateId: c.id,
          headline: c.headline,
          bio: c.bio,
          location: c.location,
          experienceYears: c.experienceYears,
          education: c.education,
          confirmedSkills: c.skills.map((s) => s.skill.name),
          parsedResumeData:
            latestAnalysis?.status === "COMPLETED" ? latestAnalysis.parsedData : null,
        });
      });
    }
  }

  let similarityMap = new Map<string, number>();
  if (canQuerySimilarity) {
    try {
      similarityMap = await getCandidateCosineSimilaritiesForJob(
        job.id,
        applications.map((a) => a.candidate.id)
      );
    } catch {
      similarityMap = new Map<string, number>();
    }
  }

  const scored: RecommendedCandidateItem[] = applications.map((app) => {
    const c = app.candidate;
    const confirmedSkills = c.skills.map((s) => s.skill.name);
    const evaluation = evaluateHybridMatch({
      cosineSimilarity: similarityMap.get(c.id) ?? null,
      candidateConfirmedSkills: confirmedSkills,
      jobRequiredSkills: requiredSkills,
      jobPreferredSkills: preferredSkills,
      candidateExperienceYears: c.experienceYears,
      jobExperienceMin: job.experienceMin,
      jobExperienceMax: job.experienceMax,
    });

    return {
      ...evaluation,
      applicationId: app.id,
      applicationStatus: app.status,
      appliedAt: app.appliedAt,
      candidate: {
        id: c.id,
        name: c.user.name,
        headline: c.headline,
        location: c.location,
        experienceYears: c.experienceYears,
        education: c.education,
        confirmedSkills,
      },
    };
  });

  scored.sort((a, b) => {
    const cmp = compareMatchItems(a, b);
    if (cmp !== 0) return cmp;
    return b.appliedAt.getTime() - a.appliedAt.getTime();
  });

  const total = scored.length;
  const totalPages = Math.ceil(total / query.limit);
  const start = (query.page - 1) * query.limit;
  const items = scored.slice(start, start + query.limit);

  return {
    job: { id: job.id, title: job.title, status: job.status },
    items,
    pagination: {
      total,
      page: query.page,
      limit: query.limit,
      totalPages,
      hasNext: query.page < totalPages,
      hasPrev: query.page > 1,
    },
  };
}
