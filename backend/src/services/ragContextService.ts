import { UserRole } from "@prisma/client";
import { prisma } from "../utils/prismaClient.js";
import { AuthorizationError, NotFoundError } from "../types/index.js";
import * as jobService from "./jobService.js";
import * as recommendationService from "./recommendationService.js";
import type { RetrievedRagChunk } from "./ragRetrievalService.js";

export interface StructuredRagContext {
  role: UserRole;
  candidateSummary?: {
    headline: string | null;
    location: string | null;
    experienceYears: number | null;
    education: string | null;
    confirmedSkills: string[];
  };
  jobSummary?: {
    id: string;
    title: string;
    companyName: string;
    location: string;
    employmentType: string;
    status: string;
    experienceMin: number | null;
    experienceMax: number | null;
    requiredSkills: string[];
    preferredSkills: string[];
    description: string;
  };
  candidateMatch?: {
    matchScore: number;
    semanticScore: number;
    skillScore: number;
    experienceScore: number;
    matchedSkills: string[];
    missingRequiredSkills: string[];
    missingPreferredSkills: string[];
    explanation: string;
    isComplete: boolean;
    applicationStatus: string | null;
  };
  recruiterApplicants?: Array<{
    applicationId: string;
    candidateName: string;
    applicationStatus: string;
    experienceYears: number | null;
    matchScore: number;
    matchedSkills: string[];
    missingRequiredSkills: string[];
    missingPreferredSkills: string[];
    explanation: string;
    isComplete: boolean;
  }>;
}

export interface AssembledRagSourceRef {
  chunkId: string;
  sourceType: "JOB" | "PLATFORM_DOC";
  sourceId: string;
  title: string;
  similarity: number;
}

export interface AssembledRagContext {
  structuredFactsText: string;
  untrustedDocumentsText: string;
  sources: AssembledRagSourceRef[];
  totalChars: number;
  truncated: boolean;
}

const MAX_CONTEXT_CHARS = 12000;

/**
 * Fetches exact, role-authorized database facts by reusing existing
 * jobService and recommendationService (never recalculates scores independently
 * and never includes email, phone, or raw extractedText).
 */
export async function buildStructuredRagContext(
  userId: string,
  role: UserRole,
  contextJobId?: string
): Promise<StructuredRagContext> {
  if (role === "ADMIN") {
    if (contextJobId) {
      throw new AuthorizationError(
        "Administrators cannot access private job or candidate context via RAG"
      );
    }
    return { role: "ADMIN" };
  }

  if (role === "CANDIDATE") {
    const profile = await prisma.candidateProfile.findUnique({
      where: { userId },
      select: {
        id: true,
        headline: true,
        location: true,
        experienceYears: true,
        education: true,
        skills: { include: { skill: { select: { name: true } } } },
      },
    });

    if (!profile) {
      throw new NotFoundError("Candidate profile not found");
    }

    const result: StructuredRagContext = {
      role: "CANDIDATE",
      candidateSummary: {
        headline: profile.headline,
        location: profile.location,
        experienceYears: profile.experienceYears,
        education: profile.education,
        confirmedSkills: profile.skills.map((s) => s.skill.name),
      },
    };

    if (contextJobId) {
      const job = await jobService.getPublicJobById(contextJobId);
      result.jobSummary = {
        id: job.id,
        title: job.title,
        companyName: job.company.name,
        location: job.location,
        employmentType: job.employmentType,
        status: job.status,
        experienceMin: job.experienceMin,
        experienceMax: job.experienceMax,
        requiredSkills: job.requiredSkills,
        preferredSkills: job.preferredSkills,
        description: job.description,
      };

      const recs = await recommendationService.getRecommendedJobsForCandidate(
        userId,
        { page: 1, limit: 50 }
      );
      const matchedJobRec = recs.items.find((i) => i.job.id === contextJobId);

      const app = await prisma.application.findUnique({
        where: {
          candidateId_jobId: {
            candidateId: profile.id,
            jobId: contextJobId,
          },
        },
        select: { status: true },
      });

      if (matchedJobRec) {
        result.candidateMatch = {
          matchScore: matchedJobRec.matchScore,
          semanticScore: matchedJobRec.breakdown.semanticSimilarity.score,
          skillScore: matchedJobRec.breakdown.skillOverlap.score,
          experienceScore: matchedJobRec.breakdown.experienceFit.score,
          matchedSkills: matchedJobRec.matchedSkills,
          missingRequiredSkills: matchedJobRec.missingRequiredSkills,
          missingPreferredSkills: matchedJobRec.missingPreferredSkills,
          explanation: matchedJobRec.explanation,
          isComplete: matchedJobRec.dataCompleteness.isComplete,
          applicationStatus: app?.status ?? null,
        };
      }
    }

    return result;
  }

  // RECRUITER
  const context: StructuredRagContext = { role: "RECRUITER" };

  if (contextJobId) {
    const job = await jobService.getRecruiterJobById(contextJobId, userId);
    context.jobSummary = {
      id: job.id,
      title: job.title,
      companyName: job.company.name,
      location: job.location,
      employmentType: job.employmentType,
      status: job.status,
      experienceMin: job.experienceMin,
      experienceMax: job.experienceMax,
      requiredSkills: job.requiredSkills,
      preferredSkills: job.preferredSkills,
      description: job.description,
    };

    const applicantRecs =
      await recommendationService.getRecommendedCandidatesForJob(
        contextJobId,
        userId,
        { page: 1, limit: 10 }
      );

    context.recruiterApplicants = applicantRecs.items.map((item) => ({
      applicationId: item.applicationId,
      candidateName: item.candidate.name,
      applicationStatus: item.applicationStatus,
      experienceYears: item.candidate.experienceYears,
      matchScore: item.matchScore,
      matchedSkills: item.matchedSkills,
      missingRequiredSkills: item.missingRequiredSkills,
      missingPreferredSkills: item.missingPreferredSkills,
      explanation: item.explanation,
      isComplete: item.dataCompleteness.isComplete,
    }));
  }

  return context;
}

function escapeUntrustedTag(text: string): string {
  return text.replace(/<\/untrusted_context>/gi, "[/untrusted_context]");
}

function formatStructuredFacts(facts: StructuredRagContext): string {
  const lines: string[] = [`Role: ${facts.role}`];

  if (facts.candidateSummary) {
    const c = facts.candidateSummary;
    lines.push(
      `Candidate Profile: headline=${c.headline ?? "N/A"}, location=${
        c.location ?? "N/A"
      }, experienceYears=${c.experienceYears ?? "N/A"}, education=${
        c.education ?? "N/A"
      }`
    );
    lines.push(
      `Confirmed Skills (${c.confirmedSkills.length}): ${
        c.confirmedSkills.join(", ") || "None"
      }`
    );
  }

  if (facts.jobSummary) {
    const j = facts.jobSummary;
    lines.push(
      `Selected Job: ${j.title} at ${j.companyName} (${j.status}, ${j.location}, ${j.employmentType})`
    );
    lines.push(
      `Job Experience Range: ${j.experienceMin ?? "N/A"} to ${
        j.experienceMax ?? "N/A"
      } years`
    );
    lines.push(
      `Required Skills: ${j.requiredSkills.join(", ") || "None listed"}`
    );
    lines.push(
      `Preferred Skills: ${j.preferredSkills.join(", ") || "None listed"}`
    );
  }

  if (facts.candidateMatch) {
    const m = facts.candidateMatch;
    lines.push(
      `Hybrid Match Score: ${m.matchScore}% (Semantic: ${m.semanticScore}%, Skills: ${m.skillScore}%, Experience: ${m.experienceScore}%, Complete: ${m.isComplete})`
    );
    lines.push(`Matched Skills: ${m.matchedSkills.join(", ") || "None"}`);
    lines.push(
      `Missing Required Skills: ${m.missingRequiredSkills.join(", ") || "None"}`
    );
    lines.push(
      `Missing Preferred Skills: ${m.missingPreferredSkills.join(", ") || "None"}`
    );
    lines.push(`Application Status: ${m.applicationStatus ?? "Not applied"}`);
    lines.push(`Match Explanation: ${m.explanation}`);
  }

  if (facts.recruiterApplicants) {
    lines.push(`Ranked Applicants (${facts.recruiterApplicants.length}):`);
    for (const a of facts.recruiterApplicants) {
      lines.push(
        `- ${a.candidateName} (${a.applicationStatus}): match=${a.matchScore}%, exp=${
          a.experienceYears ?? "N/A"
        } yrs, matched=[${a.matchedSkills.join(", ")}], missingRequired=[${a.missingRequiredSkills.join(
          ", "
        )}]`
      );
    }
  }

  return lines.join("\n");
}

/**
 * Assembles structured database facts separately from untrusted retrieved chunks,
 * enforcing a bounded context size and preserving citation source IDs.
 */
export function assembleRagContext(
  structuredFacts: StructuredRagContext,
  retrievedChunks: RetrievedRagChunk[],
  maxChars: number = MAX_CONTEXT_CHARS
): AssembledRagContext {
  const structuredFactsText = formatStructuredFacts(structuredFacts);
  const remainingBudget = Math.max(500, maxChars - structuredFactsText.length);

  const chunkBlocks: string[] = [];
  const sources: AssembledRagSourceRef[] = [];
  let usedDocChars = 0;
  let truncated = false;

  for (const chunk of retrievedChunks) {
    const safeContent = escapeUntrustedTag(chunk.content);
    const block = `<untrusted_context chunkId="${chunk.chunkId}" sourceType="${chunk.sourceType}" sourceId="${chunk.sourceId}" title="${chunk.title}">\n${safeContent}\n</untrusted_context>`;

    if (usedDocChars + block.length > remainingBudget) {
      truncated = true;
      break;
    }

    chunkBlocks.push(block);
    usedDocChars += block.length + 1;
    sources.push({
      chunkId: chunk.chunkId,
      sourceType: chunk.sourceType,
      sourceId: chunk.sourceId,
      title: chunk.title,
      similarity: chunk.similarity,
    });
  }

  const untrustedDocumentsText = chunkBlocks.join("\n");
  return {
    structuredFactsText,
    untrustedDocumentsText,
    sources,
    totalChars: structuredFactsText.length + untrustedDocumentsText.length,
    truncated,
  };
}
