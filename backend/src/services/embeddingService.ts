import crypto from "crypto";
import { prisma } from "../utils/prismaClient.js";
import {
  getEmbeddingProvider,
  getResolvedEmbeddingConfig,
} from "./embeddingProvider.js";
import { parsedResumeSchema } from "../validators/resumeAnalysisValidator.js";

export interface CandidateEmbeddingSource {
  candidateId: string;
  headline: string | null;
  bio: string | null;
  location: string | null;
  experienceYears: number | null;
  education: string | null;
  confirmedSkills: string[];
  parsedResumeData: unknown | null;
}

export interface JobEmbeddingSource {
  jobId: string;
  title: string;
  description: string;
  location: string;
  employmentType: string;
  experienceMin: number | null;
  experienceMax: number | null;
  requiredSkills: string[];
  preferredSkills: string[];
}

export interface EmbeddingSyncResult {
  status: "ready" | "cached" | "skipped_empty" | "unavailable";
  reason?: string;
}

export function computeSourceHash(canonicalText: string): string {
  return crypto.createHash("sha256").update(canonicalText, "utf8").digest("hex");
}

export function formatVectorLiteral(vector: number[]): string {
  return `[${vector.join(",")}]`;
}

/**
 * Builds canonical text for candidate embedding using ONLY:
 * - profile headline, bio, location, experienceYears, education
 * - confirmed CandidateSkill names
 * - structured ResumeAnalysis.parsedData (excluding contact PII & raw text)
 */
export function buildCandidateEmbeddingText(source: CandidateEmbeddingSource): string {
  const parts: string[] = [];

  if (source.headline?.trim()) parts.push(`Headline: ${source.headline.trim()}`);
  if (source.bio?.trim()) parts.push(`Bio: ${source.bio.trim()}`);
  if (source.location?.trim()) parts.push(`Location: ${source.location.trim()}`);
  if (source.experienceYears !== null && source.experienceYears !== undefined) {
    parts.push(`Experience Years: ${source.experienceYears}`);
  }
  if (source.education?.trim()) parts.push(`Education: ${source.education.trim()}`);

  const sortedSkills = Array.from(
    new Set(source.confirmedSkills.map((s) => s.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));
  if (sortedSkills.length > 0) {
    parts.push(`Confirmed Skills: ${sortedSkills.join(", ")}`);
  }

  if (source.parsedResumeData) {
    const parsed = parsedResumeSchema.safeParse(source.parsedResumeData);
    if (parsed.success) {
      const data = parsed.data;
      if (data.summary?.trim()) {
        parts.push(`Resume Summary: ${data.summary.trim()}`);
      }
      if (data.education.length > 0) {
        const eduLines = data.education.map((e) =>
          [e.degree, e.fieldOfStudy, e.institution].filter(Boolean).join(" - ")
        );
        parts.push(`Structured Education: ${eduLines.join("; ")}`);
      }
      if (data.experience.length > 0) {
        const expLines = data.experience.map((exp) => {
          const header = [exp.role, exp.company].filter(Boolean).join(" at ");
          const highlights = exp.highlights.slice(0, 5).join(". ");
          return highlights ? `${header}: ${highlights}` : header;
        });
        parts.push(`Work Experience: ${expLines.join("; ")}`);
      }
      if (data.projects.length > 0) {
        const projLines = data.projects.map((p) => {
          const tech = p.technologies.length > 0 ? ` (${p.technologies.join(", ")})` : "";
          return `${p.name}${tech}${p.description ? `: ${p.description}` : ""}`;
        });
        parts.push(`Projects: ${projLines.join("; ")}`);
      }
      if (data.certifications.length > 0) {
        parts.push(`Certifications: ${data.certifications.join(", ")}`);
      }
    }
  }

  return parts.join("\n").trim();
}

export function buildJobEmbeddingText(source: JobEmbeddingSource): string {
  const parts: string[] = [
    `Title: ${source.title.trim()}`,
    `Employment Type: ${source.employmentType}`,
    `Location: ${source.location.trim()}`,
  ];

  if (source.experienceMin !== null || source.experienceMax !== null) {
    parts.push(
      `Experience Required: ${source.experienceMin ?? 0} to ${
        source.experienceMax ?? "open"
      } years`
    );
  }

  const reqSorted = Array.from(
    new Set(source.requiredSkills.map((s) => s.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));
  if (reqSorted.length > 0) {
    parts.push(`Required Skills: ${reqSorted.join(", ")}`);
  }

  const prefSorted = Array.from(
    new Set(source.preferredSkills.map((s) => s.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));
  if (prefSorted.length > 0) {
    parts.push(`Preferred Skills: ${prefSorted.join(", ")}`);
  }

  if (source.description.trim()) {
    parts.push(`Description: ${source.description.trim()}`);
  }

  return parts.join("\n").trim();
}

export async function ensureCandidateEmbedding(
  source: CandidateEmbeddingSource
): Promise<EmbeddingSyncResult> {
  const canonicalText = buildCandidateEmbeddingText(source);
  if (!canonicalText) {
    return { status: "skipped_empty", reason: "No candidate profile or confirmed skill data available." };
  }

  const config = getResolvedEmbeddingConfig();
  if (config.provider === "none") {
    return { status: "unavailable", reason: "Embedding provider is not configured." };
  }

  const sourceHash = computeSourceHash(canonicalText);

  try {
    const existing = await prisma.$queryRaw<
      Array<{ sourceHash: string; model: string; dimensions: number }>
    >`
      SELECT "sourceHash", "model", "dimensions"
      FROM "CandidateEmbedding"
      WHERE "candidateId" = ${source.candidateId}::uuid
      LIMIT 1
    `;

    if (
      existing.length > 0 &&
      existing[0].sourceHash === sourceHash &&
      existing[0].model === config.model &&
      existing[0].dimensions === config.dimensions
    ) {
      return { status: "cached" };
    }

    const provider = getEmbeddingProvider();
    const { vector, model, dimensions } = await provider.embedText(canonicalText);
    const vectorLiteral = formatVectorLiteral(vector);

    await prisma.$executeRaw`
      INSERT INTO "CandidateEmbedding" ("id", "candidateId", "embedding", "sourceHash", "model", "dimensions", "createdAt", "updatedAt")
      VALUES (gen_random_uuid(), ${source.candidateId}::uuid, ${vectorLiteral}::vector, ${sourceHash}, ${model}, ${dimensions}, NOW(), NOW())
      ON CONFLICT ("candidateId")
      DO UPDATE SET
        "embedding" = EXCLUDED."embedding",
        "sourceHash" = EXCLUDED."sourceHash",
        "model" = EXCLUDED."model",
        "dimensions" = EXCLUDED."dimensions",
        "updatedAt" = NOW()
    `;

    return { status: "ready" };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Embedding generation unavailable";
    return { status: "unavailable", reason: message };
  }
}

export async function ensureJobEmbedding(
  source: JobEmbeddingSource
): Promise<EmbeddingSyncResult> {
  const canonicalText = buildJobEmbeddingText(source);
  if (!canonicalText) {
    return { status: "skipped_empty", reason: "No job description data available." };
  }

  const config = getResolvedEmbeddingConfig();
  if (config.provider === "none") {
    return { status: "unavailable", reason: "Embedding provider is not configured." };
  }

  const sourceHash = computeSourceHash(canonicalText);

  try {
    const existing = await prisma.$queryRaw<
      Array<{ sourceHash: string; model: string; dimensions: number }>
    >`
      SELECT "sourceHash", "model", "dimensions"
      FROM "JobEmbedding"
      WHERE "jobId" = ${source.jobId}::uuid
      LIMIT 1
    `;

    if (
      existing.length > 0 &&
      existing[0].sourceHash === sourceHash &&
      existing[0].model === config.model &&
      existing[0].dimensions === config.dimensions
    ) {
      return { status: "cached" };
    }

    const provider = getEmbeddingProvider();
    const { vector, model, dimensions } = await provider.embedText(canonicalText);
    const vectorLiteral = formatVectorLiteral(vector);

    await prisma.$executeRaw`
      INSERT INTO "JobEmbedding" ("id", "jobId", "embedding", "sourceHash", "model", "dimensions", "createdAt", "updatedAt")
      VALUES (gen_random_uuid(), ${source.jobId}::uuid, ${vectorLiteral}::vector, ${sourceHash}, ${model}, ${dimensions}, NOW(), NOW())
      ON CONFLICT ("jobId")
      DO UPDATE SET
        "embedding" = EXCLUDED."embedding",
        "sourceHash" = EXCLUDED."sourceHash",
        "model" = EXCLUDED."model",
        "dimensions" = EXCLUDED."dimensions",
        "updatedAt" = NOW()
    `;

    return { status: "ready" };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Embedding generation unavailable";
    return { status: "unavailable", reason: message };
  }
}

export async function getJobCosineSimilaritiesForCandidate(
  candidateId: string,
  jobIds: string[]
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (jobIds.length === 0) return map;

  const rows = await prisma.$queryRaw<Array<{ jobId: string; similarity: number }>>`
    SELECT j."jobId", (1 - (j."embedding" <=> c."embedding")) AS similarity
    FROM "JobEmbedding" j
    INNER JOIN "CandidateEmbedding" c ON c."candidateId" = ${candidateId}::uuid
    WHERE j."jobId" = ANY(${jobIds}::uuid[])
  `;

  for (const row of rows) {
    map.set(row.jobId, Number(row.similarity));
  }
  return map;
}

export async function getCandidateCosineSimilaritiesForJob(
  jobId: string,
  candidateIds: string[]
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (candidateIds.length === 0) return map;

  const rows = await prisma.$queryRaw<
    Array<{ candidateId: string; similarity: number }>
  >`
    SELECT c."candidateId", (1 - (c."embedding" <=> j."embedding")) AS similarity
    FROM "CandidateEmbedding" c
    INNER JOIN "JobEmbedding" j ON j."jobId" = ${jobId}::uuid
    WHERE c."candidateId" = ANY(${candidateIds}::uuid[])
  `;

  for (const row of rows) {
    map.set(row.candidateId, Number(row.similarity));
  }
  return map;
}
