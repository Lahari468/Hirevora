import fs from "fs/promises";
import path from "path";
import { prisma } from "../utils/prismaClient.js";
import { chunkText } from "../utils/textChunker.js";
import { AppError } from "../types/index.js";
import {
  getEmbeddingProvider,
  getResolvedEmbeddingConfig,
  REQUIRED_VECTOR_DIMENSIONS,
} from "./embeddingProvider.js";
import { computeSourceHash, formatVectorLiteral } from "./embeddingService.js";

export type RagSourceType = "JOB" | "PLATFORM_DOC";

export interface SyncDocumentInput {
  sourceType: RagSourceType;
  sourceId: string;
  ownerUserId: string | null;
  title: string;
  text: string;
  metadata?: Record<string, unknown>;
}

export interface SyncDocumentResult {
  sourceType: RagSourceType;
  sourceId: string;
  status: "synced" | "cached" | "skipped_empty" | "removed_ineligible" | "failed_preserved";
  totalChunks: number;
  embeddedChunks: number;
  reusedChunks: number;
  removedObsoleteChunks: number;
  reason?: string;
}

const ALLOWLISTED_PLATFORM_DOCS: Record<
  string,
  {
    title: string;
    visibility: "ADMIN" | "RECRUITER" | "CANDIDATE";
    visibleRoles: Array<"ADMIN" | "RECRUITER" | "CANDIDATE">;
    relativePath?: string;
    builtInContent?: string;
  }
> = {
  "platform-readme": {
    title: "Hirevora Platform Overview (README)",
    visibility: "ADMIN",
    visibleRoles: ["ADMIN"],
    relativePath: path.resolve(process.cwd(), "../README.md"),
  },
  "platform-policies": {
    title: "Hirevora RBAC, Privacy & AI Governance Policy",
    visibility: "ADMIN",
    visibleRoles: ["ADMIN", "RECRUITER", "CANDIDATE"],
    builtInContent: [
      "# Hirevora Platform Governance & Policies",
      "",
      "## Role-Based Access Control (RBAC)",
      "- CANDIDATE: Can manage own profile, upload private resumes, analyze own resumes, confirm own skills, browse OPEN jobs, apply to jobs, and view own offers/interviews.",
      "- RECRUITER: Can manage own company, create/edit DRAFT jobs, publish/close own jobs, view applications for own jobs, schedule interviews, and issue offers.",
      "- ADMIN: Can monitor users, companies, jobs, review moderation reports, inspect audit logs, and view platform analytics.",
      "",
      "## Privacy & Security Controls",
      "- Private resumes are stored outside public static routes and served only via authenticated ownership-checked download endpoints.",
      "- Unconfirmed AI-extracted resume skills are never automatically marked verified (isVerified=false).",
      "- AI matching scores are compatibility indicators (50% Semantic Similarity, 35% Skill Overlap, 15% Experience Fit) and never automated hiring decisions.",
      "- Recruiters can only access candidate details for applicants who applied to jobs owned by that recruiter; raw extracted resume text is never exposed.",
    ].join("\n"),
  },
};

export function isAllowlistedPlatformDoc(docKey: string): boolean {
  return Object.prototype.hasOwnProperty.call(ALLOWLISTED_PLATFORM_DOCS, docKey);
}

export function getAllowlistedPlatformDocKeys(): string[] {
  return Object.keys(ALLOWLISTED_PLATFORM_DOCS);
}

/**
 * Synchronizes document chunks and 768-dim embeddings into RagDocumentChunk.
 * Preserves previously valid chunks if the embedding provider fails mid-sync,
 * and cleans up obsolete trailing chunks only after all chunks succeed.
 */
export async function syncDocumentChunks(
  input: SyncDocumentInput
): Promise<SyncDocumentResult> {
  const chunks = chunkText(input.text);

  if (chunks.length === 0) {
    const deleted = await prisma.$executeRaw`
      DELETE FROM "RagDocumentChunk"
      WHERE "sourceType" = ${input.sourceType}
        AND "sourceId" = ${input.sourceId}
    `;
    return {
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      status: "skipped_empty",
      totalChunks: 0,
      embeddedChunks: 0,
      reusedChunks: 0,
      removedObsoleteChunks: Number(deleted),
    };
  }

  const config = getResolvedEmbeddingConfig();
  if (config.provider === "none") {
    return {
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      status: "failed_preserved",
      totalChunks: chunks.length,
      embeddedChunks: 0,
      reusedChunks: 0,
      removedObsoleteChunks: 0,
      reason: "Embedding provider is not configured.",
    };
  }

  const existingRows = await prisma.$queryRaw<
    Array<{ chunkIndex: number; sourceHash: string; model: string; dimensions: number }>
  >`
    SELECT "chunkIndex", "sourceHash", "model", "dimensions"
    FROM "RagDocumentChunk"
    WHERE "sourceType" = ${input.sourceType}
      AND "sourceId" = ${input.sourceId}
    ORDER BY "chunkIndex" ASC
  `;

  const existingByIndex = new Map(existingRows.map((r) => [r.chunkIndex, r]));

  interface PreparedChunk {
    chunkIndex: number;
    content: string;
    sourceHash: string;
    reused: boolean;
    vectorLiteral?: string;
    model: string;
    dimensions: number;
  }

  const prepared: PreparedChunk[] = [];
  let embeddedChunks = 0;
  let reusedChunks = 0;

  try {
    const provider = getEmbeddingProvider();

    for (let i = 0; i < chunks.length; i++) {
      const content = chunks[i];
      const sourceHash = computeSourceHash(`${input.title}\n${content}`);
      const existing = existingByIndex.get(i);

      if (
        existing &&
        existing.sourceHash === sourceHash &&
        existing.model === config.model &&
        existing.dimensions === config.dimensions
      ) {
        reusedChunks++;
        prepared.push({
          chunkIndex: i,
          content,
          sourceHash,
          reused: true,
          model: existing.model,
          dimensions: existing.dimensions,
        });
        continue;
      }

      const result = await provider.embedText(`${input.title}\n\n${content}`);
      if (
        result.vector.length !== REQUIRED_VECTOR_DIMENSIONS ||
        result.dimensions !== REQUIRED_VECTOR_DIMENSIONS
      ) {
        throw new AppError(
          502,
          "AI_INVALID_RESPONSE",
          `Expected ${REQUIRED_VECTOR_DIMENSIONS}-dimensional embedding vector, got ${result.vector.length}`
        );
      }

      embeddedChunks++;
      prepared.push({
        chunkIndex: i,
        content,
        sourceHash,
        reused: false,
        vectorLiteral: formatVectorLiteral(result.vector),
        model: result.model,
        dimensions: result.dimensions,
      });
    }
  } catch (error) {
    const reason =
      error instanceof Error ? error.message : "Embedding generation failed";
    return {
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      status: "failed_preserved",
      totalChunks: chunks.length,
      embeddedChunks: 0,
      reusedChunks,
      removedObsoleteChunks: 0,
      reason,
    };
  }

  const metadataJson = JSON.stringify(input.metadata ?? {});

  for (const item of prepared) {
    if (item.reused) {
      await prisma.$executeRaw`
        UPDATE "RagDocumentChunk"
        SET "metadata" = ${metadataJson}::jsonb,
            "ownerUserId" = ${input.ownerUserId}::uuid,
            "updatedAt" = NOW()
        WHERE "sourceType" = ${input.sourceType}
          AND "sourceId" = ${input.sourceId}
          AND "chunkIndex" = ${item.chunkIndex}
          AND (
            "metadata" IS DISTINCT FROM ${metadataJson}::jsonb
            OR "ownerUserId" IS DISTINCT FROM ${input.ownerUserId}::uuid
          )
      `;
      continue;
    }

    await prisma.$executeRaw`
      INSERT INTO "RagDocumentChunk" (
        "id", "sourceType", "sourceId", "ownerUserId", "chunkIndex",
        "title", "content", "metadata", "sourceHash", "model", "dimensions",
        "embedding", "createdAt", "updatedAt"
      )
      VALUES (
        gen_random_uuid(),
        ${input.sourceType},
        ${input.sourceId},
        ${input.ownerUserId}::uuid,
        ${item.chunkIndex},
        ${input.title},
        ${item.content},
        ${metadataJson}::jsonb,
        ${item.sourceHash},
        ${item.model},
        ${item.dimensions},
        ${item.vectorLiteral}::vector,
        NOW(),
        NOW()
      )
      ON CONFLICT ("sourceType", "sourceId", "chunkIndex")
      DO UPDATE SET
        "ownerUserId" = EXCLUDED."ownerUserId",
        "title" = EXCLUDED."title",
        "content" = EXCLUDED."content",
        "metadata" = EXCLUDED."metadata",
        "sourceHash" = EXCLUDED."sourceHash",
        "model" = EXCLUDED."model",
        "dimensions" = EXCLUDED."dimensions",
        "embedding" = EXCLUDED."embedding",
        "updatedAt" = NOW()
    `;
  }

  const removed = await prisma.$executeRaw`
    DELETE FROM "RagDocumentChunk"
    WHERE "sourceType" = ${input.sourceType}
      AND "sourceId" = ${input.sourceId}
      AND "chunkIndex" >= ${chunks.length}
  `;

  return {
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    status: embeddedChunks === 0 && Number(removed) === 0 ? "cached" : "synced",
    totalChunks: chunks.length,
    embeddedChunks,
    reusedChunks,
    removedObsoleteChunks: Number(removed),
  };
}

const jobSyncQueue = new Map<string, Promise<SyncDocumentResult>>();

async function runSyncJobDocument(jobId: string): Promise<SyncDocumentResult> {
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    include: {
      company: { select: { id: true, name: true, location: true } },
      skills: { include: { skill: { select: { name: true } } } },
    },
  });

  if (!job || job.status !== "OPEN") {
    const removed = await prisma.$executeRaw`
      DELETE FROM "RagDocumentChunk"
      WHERE "sourceType" = 'JOB'
        AND "sourceId" = ${jobId}
    `;
    return {
      sourceType: "JOB",
      sourceId: jobId,
      status: "removed_ineligible",
      totalChunks: 0,
      embeddedChunks: 0,
      reusedChunks: 0,
      removedObsoleteChunks: Number(removed),
    };
  }

  const requiredSkills = job.skills
    .filter((s) => s.isRequired !== false)
    .map((s) => s.skill.name);
  const preferredSkills = job.skills
    .filter((s) => s.isRequired === false)
    .map((s) => s.skill.name);

  const lines = [
    `Job Title: ${job.title}`,
    `Company: ${job.company.name}`,
    `Location: ${job.location}`,
    `Employment Type: ${job.employmentType}`,
    job.experienceMin !== null || job.experienceMax !== null
      ? `Experience Range: ${job.experienceMin ?? 0} to ${job.experienceMax ?? "open"} years`
      : null,
    requiredSkills.length > 0 ? `Required Skills: ${requiredSkills.join(", ")}` : null,
    preferredSkills.length > 0 ? `Preferred Skills: ${preferredSkills.join(", ")}` : null,
    "",
    job.description,
  ].filter((line): line is string => line !== null);

  return syncDocumentChunks({
    sourceType: "JOB",
    sourceId: job.id,
    ownerUserId: job.recruiterId,
    title: `${job.title} — ${job.company.name}`,
    text: lines.join("\n"),
    metadata: {
      jobId: job.id,
      companyId: job.companyId,
      companyName: job.company.name,
      recruiterId: job.recruiterId,
      status: job.status,
    },
  });
}

/**
 * Ingests a single OPEN job into RagDocumentChunk, or removes its stale chunks
 * if the job was deleted, closed, or reverted to DRAFT.
 * Serializes concurrent syncs for the same jobId to avoid stale-overwrite races.
 */
export async function syncJobDocument(jobId: string): Promise<SyncDocumentResult> {
  const previous = jobSyncQueue.get(jobId) ?? Promise.resolve(undefined as unknown as SyncDocumentResult);
  const current = previous
    .catch(() => undefined)
    .then(() => runSyncJobDocument(jobId));

  jobSyncQueue.set(jobId, current);
  try {
    return await current;
  } finally {
    if (jobSyncQueue.get(jobId) === current) {
      jobSyncQueue.delete(jobId);
    }
  }
}

/**
 * Best-effort lifecycle wrapper so job publish/update/close/delete operations
 * never fail or roll back when the AI embedding provider is unavailable.
 */
export async function syncJobDocumentSafely(
  jobId: string
): Promise<SyncDocumentResult | null> {
  try {
    const result = await syncJobDocument(jobId);
    if (result.status === "failed_preserved" && process.env.NODE_ENV !== "test") {
      console.warn("[RagIngestion] Job RAG sync deferred; existing chunks preserved", {
        jobId,
        reason: result.reason ?? "unavailable",
      });
    }
    return result;
  } catch (error) {
    if (process.env.NODE_ENV !== "test") {
      console.warn("[RagIngestion] Unexpected error during job RAG sync", {
        jobId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    return null;
  }
}

/**
 * Synchronizes all OPEN jobs and purges chunks belonging to closed/deleted jobs.
 */
export async function syncAllOpenJobDocuments(): Promise<{
  results: SyncDocumentResult[];
  purgedStaleJobs: number;
}> {
  const openJobs = await prisma.job.findMany({
    where: { status: "OPEN" },
    select: { id: true },
    orderBy: { createdAt: "desc" },
  });

  const openIds = openJobs.map((j) => j.id);
  const purged =
    openIds.length === 0
      ? await prisma.$executeRaw`
          DELETE FROM "RagDocumentChunk" WHERE "sourceType" = 'JOB'
        `
      : await prisma.$executeRaw`
          DELETE FROM "RagDocumentChunk"
          WHERE "sourceType" = 'JOB'
            AND NOT ("sourceId" = ANY(${openIds}::text[]))
        `;

  const results: SyncDocumentResult[] = [];
  for (const job of openJobs) {
    results.push(await syncJobDocument(job.id));
  }

  return { results, purgedStaleJobs: Number(purged) };
}

/**
 * Ingests a single allowlisted platform documentation source.
 * Rejects non-allowlisted keys so secrets, .env files, logs, or PII can never be ingested.
 */
export async function syncAllowlistedPlatformDoc(
  docKey: string
): Promise<SyncDocumentResult> {
  if (!isAllowlistedPlatformDoc(docKey)) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      `Document key '${docKey}' is not in the approved platform documentation allowlist`
    );
  }

  const spec = ALLOWLISTED_PLATFORM_DOCS[docKey];
  let content = spec.builtInContent ?? "";

  if (!content && spec.relativePath) {
    content = await fs.readFile(spec.relativePath, "utf8");
  }

  return syncDocumentChunks({
    sourceType: "PLATFORM_DOC",
    sourceId: docKey,
    ownerUserId: null,
    title: spec.title,
    text: content,
    metadata: {
      docKey,
      visibility: spec.visibility,
      visibleRoles: spec.visibleRoles,
    },
  });
}

export async function syncAllAllowlistedPlatformDocs(): Promise<SyncDocumentResult[]> {
  const results: SyncDocumentResult[] = [];
  for (const key of getAllowlistedPlatformDocKeys()) {
    results.push(await syncAllowlistedPlatformDoc(key));
  }
  return results;
}
