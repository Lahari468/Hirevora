import { prisma } from "../utils/prismaClient.js";
import { NotFoundError, ValidationError } from "../types/index.js";
import { extractResumeTextFromStorage } from "../utils/pdfExtractor.js";
import { getResumeParserProvider } from "./aiProvider.js";
import { normalizeSkillList } from "../utils/skillNormalizer.js";
import {
  parsedResumeSchema,
  type ParsedResumeData,
  type UpdateResumeAnalysisRequest,
} from "../validators/resumeAnalysisValidator.js";

export interface SavedCandidateSkillItem {
  id: string;
  name: string;
  isVerified: boolean;
}

export interface ResumeAnalysisResponse {
  resumeId: string;
  fileName: string;
  status: "NOT_STARTED" | "PENDING" | "COMPLETED" | "FAILED";
  parsedData: ParsedResumeData | null;
  errorMessage: string | null;
  analyzedAt: Date | null;
  confirmedAt: Date | null;
  savedSkills: SavedCandidateSkillItem[];
}

export interface RecruiterResumeAnalysisResponse {
  resumeId: string;
  fileName: string;
  status: "NOT_STARTED" | "PENDING" | "COMPLETED" | "FAILED";
  parsedData: ParsedResumeData | null;
  analyzedAt: Date | null;
  confirmedAt: Date | null;
  candidateSkills: SavedCandidateSkillItem[];
}

async function getOwnedResume(resumeId: string, userId: string) {
  const candidateProfile = await prisma.candidateProfile.findUnique({
    where: { userId },
  });

  if (!candidateProfile) {
    throw new NotFoundError("Candidate profile not found");
  }

  const resume = await prisma.resume.findUnique({
    where: { id: resumeId },
    include: { analysis: true },
  });

  if (!resume || resume.candidateId !== candidateProfile.id) {
    throw new NotFoundError("Resume not found");
  }

  return { candidateProfile, resume };
}

async function getCandidateSavedSkills(
  candidateId: string
): Promise<SavedCandidateSkillItem[]> {
  const rows = await prisma.candidateSkill.findMany({
    where: { candidateId },
    include: { skill: { select: { id: true, name: true } } },
    orderBy: { createdAt: "asc" },
  });

  return rows.map((row) => ({
    id: row.skill.id,
    name: row.skill.name,
    isVerified: row.isVerified,
  }));
}

async function normalizeParsedSkillsAgainstDb(
  parsed: ParsedResumeData
): Promise<ParsedResumeData> {
  const existingSkills = await prisma.skill.findMany({
    select: { name: true },
  });
  const dbNames = existingSkills.map((s) => s.name);

  return {
    ...parsed,
    technicalSkills: normalizeSkillList(parsed.technicalSkills, dbNames),
    toolsAndTechnologies: normalizeSkillList(parsed.toolsAndTechnologies, dbNames),
  };
}

function toParsedData(raw: unknown): ParsedResumeData | null {
  if (!raw) return null;
  const parsed = parsedResumeSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

const inFlightAnalyses = new Map<string, Promise<ResumeAnalysisResponse>>();

async function executeCandidateResumeAnalysis(
  resume: { id: string; fileUrl: string; fileName: string },
  candidateProfileId: string
): Promise<ResumeAnalysisResponse> {
  await prisma.resumeAnalysis.upsert({
    where: { resumeId: resume.id },
    create: {
      resumeId: resume.id,
      status: "PENDING",
      errorMessage: null,
    },
    update: {
      status: "PENDING",
      errorMessage: null,
    },
  });

  try {
    const extractedText = await extractResumeTextFromStorage(resume.fileUrl);
    const provider = getResumeParserProvider();
    const rawParsed = await provider.parseResumeText(extractedText);
    const normalizedParsed = await normalizeParsedSkillsAgainstDb(rawParsed);

    const analysis = await prisma.resumeAnalysis.update({
      where: { resumeId: resume.id },
      data: {
        status: "COMPLETED",
        extractedText,
        parsedData: normalizedParsed,
        errorMessage: null,
        analyzedAt: new Date(),
      },
    });

    const savedSkills = await getCandidateSavedSkills(candidateProfileId);

    return {
      resumeId: resume.id,
      fileName: resume.fileName,
      status: analysis.status,
      parsedData: toParsedData(analysis.parsedData),
      errorMessage: analysis.errorMessage,
      analyzedAt: analysis.analyzedAt,
      confirmedAt: analysis.confirmedAt,
      savedSkills,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Resume analysis failed";

    await prisma.resumeAnalysis.update({
      where: { resumeId: resume.id },
      data: {
        status: "FAILED",
        errorMessage: message,
      },
    });

    throw error;
  }
}

/**
 * Run AI resume analysis for an owned candidate resume.
 * Deduplicates concurrent in-flight requests for the same resume.
 */
export async function analyzeCandidateResume(
  resumeId: string,
  userId: string
): Promise<ResumeAnalysisResponse> {
  const { candidateProfile, resume } = await getOwnedResume(resumeId, userId);

  const existingInFlight = inFlightAnalyses.get(resume.id);
  if (existingInFlight) {
    return existingInFlight;
  }

  const work = executeCandidateResumeAnalysis(resume, candidateProfile.id).finally(() => {
    inFlightAnalyses.delete(resume.id);
  });
  inFlightAnalyses.set(resume.id, work);
  return work;
}

/**
 * Retrieve the latest parsing result for an owned candidate resume.
 */
export async function getCandidateResumeAnalysis(
  resumeId: string,
  userId: string
): Promise<ResumeAnalysisResponse> {
  const { candidateProfile, resume } = await getOwnedResume(resumeId, userId);
  const savedSkills = await getCandidateSavedSkills(candidateProfile.id);

  if (!resume.analysis) {
    return {
      resumeId: resume.id,
      fileName: resume.fileName,
      status: "NOT_STARTED",
      parsedData: null,
      errorMessage: null,
      analyzedAt: null,
      confirmedAt: null,
      savedSkills,
    };
  }

  return {
    resumeId: resume.id,
    fileName: resume.fileName,
    status: resume.analysis.status,
    parsedData: toParsedData(resume.analysis.parsedData),
    errorMessage: resume.analysis.errorMessage,
    analyzedAt: resume.analysis.analyzedAt,
    confirmedAt: resume.analysis.confirmedAt,
    savedSkills,
  };
}

/**
 * Update/review extracted resume information before confirming skills.
 */
export async function updateCandidateResumeAnalysis(
  resumeId: string,
  userId: string,
  data: UpdateResumeAnalysisRequest
): Promise<ResumeAnalysisResponse> {
  const { candidateProfile, resume } = await getOwnedResume(resumeId, userId);

  if (!resume.analysis || resume.analysis.status !== "COMPLETED") {
    throw new ValidationError("Resume must be analyzed before editing extracted data");
  }

  const normalizedParsed = await normalizeParsedSkillsAgainstDb(data);

  const updated = await prisma.resumeAnalysis.update({
    where: { resumeId: resume.id },
    data: {
      parsedData: normalizedParsed,
    },
  });

  const savedSkills = await getCandidateSavedSkills(candidateProfile.id);

  return {
    resumeId: resume.id,
    fileName: resume.fileName,
    status: updated.status,
    parsedData: toParsedData(updated.parsedData),
    errorMessage: updated.errorMessage,
    analyzedAt: updated.analyzedAt,
    confirmedAt: updated.confirmedAt,
    savedSkills,
  };
}

/**
 * Confirm and save extracted skills to the candidate's relational Skill/CandidateSkill records.
 * Never marks AI-extracted skills as verified automatically (isVerified: false).
 */
export async function confirmCandidateResumeSkills(
  resumeId: string,
  userId: string,
  requestedSkills?: string[]
): Promise<ResumeAnalysisResponse> {
  const { candidateProfile, resume } = await getOwnedResume(resumeId, userId);

  if (!resume.analysis || resume.analysis.status !== "COMPLETED") {
    throw new ValidationError("Resume must be analyzed before confirming skills");
  }

  const parsed = toParsedData(resume.analysis.parsedData);
  const rawSkills =
    requestedSkills !== undefined
      ? requestedSkills
      : [...(parsed?.technicalSkills ?? []), ...(parsed?.toolsAndTechnologies ?? [])];

  const existingDbSkills = await prisma.skill.findMany({
    select: { id: true, name: true },
  });
  const normalizedNames = normalizeSkillList(
    rawSkills,
    existingDbSkills.map((s) => s.name)
  );

  await prisma.$transaction(async (tx) => {
    const dbByLower = new Map<string, string>(
      existingDbSkills.map((s) => [s.name.toLowerCase(), s.id])
    );

    const skillIds: string[] = [];
    for (const name of normalizedNames) {
      let skillId = dbByLower.get(name.toLowerCase());
      if (!skillId) {
        const created = await tx.skill.create({ data: { name } });
        skillId = created.id;
        dbByLower.set(name.toLowerCase(), skillId);
      }
      skillIds.push(skillId);
    }

    if (skillIds.length > 0) {
      await tx.candidateSkill.createMany({
        data: skillIds.map((skillId) => ({
          candidateId: candidateProfile.id,
          skillId,
          isVerified: false,
        })),
        skipDuplicates: true,
      });
    }

    await tx.resumeAnalysis.update({
      where: { resumeId: resume.id },
      data: { confirmedAt: new Date() },
    });
  });

  return getCandidateResumeAnalysis(resumeId, userId);
}

/**
 * Retrieve structured resume analysis for an authorized recruiter
 * (only if candidate applied to a job owned by this recruiter).
 */
export async function getRecruiterResumeAnalysis(
  resumeId: string,
  recruiterId: string
): Promise<RecruiterResumeAnalysisResponse> {
  const resume = await prisma.resume.findUnique({
    where: { id: resumeId },
    include: {
      analysis: true,
      applications: {
        include: {
          job: {
            select: { recruiterId: true },
          },
        },
      },
    },
  });

  if (!resume) {
    throw new NotFoundError("Resume not found");
  }

  const hasAccess = resume.applications.some(
    (app) => app.job?.recruiterId === recruiterId
  );

  if (!hasAccess) {
    throw new NotFoundError("Resume not found");
  }

  const candidateSkills = await getCandidateSavedSkills(resume.candidateId);

  return {
    resumeId: resume.id,
    fileName: resume.fileName,
    status: resume.analysis?.status ?? "NOT_STARTED",
    parsedData:
      resume.analysis?.status === "COMPLETED"
        ? toParsedData(resume.analysis.parsedData)
        : null,
    analyzedAt: resume.analysis?.analyzedAt ?? null,
    confirmedAt: resume.analysis?.confirmedAt ?? null,
    candidateSkills,
  };
}
