import { UserRole } from "@prisma/client";
import { prisma } from "../utils/prismaClient.js";
import {
  AppError,
  AuthorizationError,
  NotFoundError,
  ValidationError,
} from "../types/index.js";
import {
  getEmbeddingProvider,
  REQUIRED_VECTOR_DIMENSIONS,
} from "./embeddingProvider.js";
import { formatVectorLiteral } from "./embeddingService.js";

export interface RetrieveChunksInput {
  userId: string;
  role: UserRole;
  query: string;
  contextJobId?: string;
  topK?: number;
  minSimilarity?: number;
}

export interface RetrievedRagChunk {
  chunkId: string;
  sourceType: "JOB" | "PLATFORM_DOC";
  sourceId: string;
  chunkIndex: number;
  title: string;
  content: string;
  similarity: number;
  metadata: Record<string, unknown>;
}

const EXPECTED_DIMENSIONS = REQUIRED_VECTOR_DIMENSIONS;
const DEFAULT_TOP_K = 6;
const DEFAULT_MIN_SIMILARITY = 0.3;

async function validateContextualJobAccess(
  userId: string,
  role: UserRole,
  contextJobId?: string
): Promise<void> {
  if (!contextJobId) return;

  if (role === "ADMIN") {
    throw new AuthorizationError(
      "Administrators cannot scope RAG retrieval to private job records"
    );
  }

  const job = await prisma.job.findUnique({
    where: { id: contextJobId },
    select: { id: true, status: true, recruiterId: true },
  });

  if (!job) {
    throw new NotFoundError("Job not found");
  }

  if (role === "CANDIDATE" && job.status !== "OPEN") {
    throw new NotFoundError("Job not found");
  }

  if (role === "RECRUITER" && job.recruiterId !== userId) {
    throw new AuthorizationError("You can only query jobs you own");
  }
}

function validateEmbeddingVector(vector: unknown): number[] {
  if (!Array.isArray(vector) || vector.length !== EXPECTED_DIMENSIONS) {
    throw new AppError(
      502,
      "AI_INVALID_RESPONSE",
      `Expected ${EXPECTED_DIMENSIONS}-dimensional query embedding, got ${
        Array.isArray(vector) ? vector.length : 0
      }`
    );
  }
  for (const v of vector) {
    if (typeof v !== "number" || !Number.isFinite(v)) {
      throw new AppError(
        502,
        "AI_INVALID_RESPONSE",
        "Query embedding contains non-finite values"
      );
    }
  }
  return vector;
}

interface RawRetrievedRow {
  id: string;
  sourceType: string;
  sourceId: string;
  chunkIndex: number;
  title: string;
  content: string;
  metadata: unknown;
  similarity: number;
}

/**
 * Retrieves top-k relevant RagDocumentChunk records with role authorization
 * enforced inside PostgreSQL SQL before vector ranking.
 */
export async function retrieveAuthorizedRagChunks(
  input: RetrieveChunksInput
): Promise<RetrievedRagChunk[]> {
  const trimmedQuery = input.query.trim();
  if (!trimmedQuery) {
    throw new ValidationError("Query cannot be empty");
  }

  const topK = Math.min(20, Math.max(1, input.topK ?? DEFAULT_TOP_K));
  const minSimilarity = Math.min(
    1,
    Math.max(0, input.minSimilarity ?? DEFAULT_MIN_SIMILARITY)
  );

  // 1. Pre-retrieval contextual authorization check
  await validateContextualJobAccess(input.userId, input.role, input.contextJobId);

  // 2. Embed query via existing provider and validate 768 dimensions
  const provider = getEmbeddingProvider();
  const embedResult = await provider.embedText(trimmedQuery);
  const vector = validateEmbeddingVector(embedResult.vector);
  const vectorLiteral = formatVectorLiteral(vector);

  const contextJobIdOrNull = input.contextJobId ?? null;
  let rows: RawRetrievedRow[];

  // 3. Role-scoped parameterized SQL (authorization enforced BEFORE vector ranking)
  if (input.role === "CANDIDATE") {
    rows = await prisma.$queryRaw<RawRetrievedRow[]>`
      SELECT
        c."id",
        c."sourceType",
        c."sourceId",
        c."chunkIndex",
        c."title",
        c."content",
        c."metadata",
        (1 - (c."embedding" <=> ${vectorLiteral}::vector)) AS similarity
      FROM "RagDocumentChunk" c
      WHERE (
        (
          c."sourceType" = 'JOB'
          AND EXISTS (
            SELECT 1 FROM "Job" j
            WHERE j."id"::text = c."sourceId"
              AND j."status" = 'OPEN'
          )
        )
        OR (
          c."sourceType" = 'PLATFORM_DOC'
          AND (
            c."metadata"->>'visibility' = 'CANDIDATE'
            OR (c."metadata"->'visibleRoles') ? 'CANDIDATE'
          )
        )
      )
      AND (
        ${contextJobIdOrNull}::text IS NULL
        OR (c."sourceType" = 'JOB' AND c."sourceId" = ${contextJobIdOrNull})
      )
      AND (1 - (c."embedding" <=> ${vectorLiteral}::vector)) >= ${minSimilarity}
      ORDER BY c."embedding" <=> ${vectorLiteral}::vector ASC
      LIMIT ${topK}
    `;
  } else if (input.role === "RECRUITER") {
    rows = await prisma.$queryRaw<RawRetrievedRow[]>`
      SELECT
        c."id",
        c."sourceType",
        c."sourceId",
        c."chunkIndex",
        c."title",
        c."content",
        c."metadata",
        (1 - (c."embedding" <=> ${vectorLiteral}::vector)) AS similarity
      FROM "RagDocumentChunk" c
      WHERE (
        (
          c."sourceType" = 'JOB'
          AND EXISTS (
            SELECT 1 FROM "Job" j
            WHERE j."id"::text = c."sourceId"
              AND j."recruiterId" = ${input.userId}::uuid
          )
        )
        OR (
          c."sourceType" = 'PLATFORM_DOC'
          AND (
            c."metadata"->>'visibility' = 'RECRUITER'
            OR (c."metadata"->'visibleRoles') ? 'RECRUITER'
          )
        )
      )
      AND (
        ${contextJobIdOrNull}::text IS NULL
        OR (c."sourceType" = 'JOB' AND c."sourceId" = ${contextJobIdOrNull})
      )
      AND (1 - (c."embedding" <=> ${vectorLiteral}::vector)) >= ${minSimilarity}
      ORDER BY c."embedding" <=> ${vectorLiteral}::vector ASC
      LIMIT ${topK}
    `;
  } else {
    // ADMIN: platform documentation only; never private candidate or recruiter records
    rows = await prisma.$queryRaw<RawRetrievedRow[]>`
      SELECT
        c."id",
        c."sourceType",
        c."sourceId",
        c."chunkIndex",
        c."title",
        c."content",
        c."metadata",
        (1 - (c."embedding" <=> ${vectorLiteral}::vector)) AS similarity
      FROM "RagDocumentChunk" c
      WHERE c."sourceType" = 'PLATFORM_DOC'
        AND (
          c."metadata"->>'visibility' = 'ADMIN'
          OR (c."metadata"->'visibleRoles') ? 'ADMIN'
        )
        AND (1 - (c."embedding" <=> ${vectorLiteral}::vector)) >= ${minSimilarity}
      ORDER BY c."embedding" <=> ${vectorLiteral}::vector ASC
      LIMIT ${topK}
    `;
  }

  return rows
    .filter((r) => Number(r.similarity) >= minSimilarity)
    .slice(0, topK)
    .map((r) => ({
      chunkId: r.id,
      sourceType: r.sourceType === "PLATFORM_DOC" ? "PLATFORM_DOC" : "JOB",
      sourceId: r.sourceId,
      chunkIndex: r.chunkIndex,
      title: r.title,
      content: r.content,
      similarity: Math.round(Number(r.similarity) * 1000) / 1000,
      metadata:
        r.metadata && typeof r.metadata === "object" && !Array.isArray(r.metadata)
          ? (r.metadata as Record<string, unknown>)
          : {},
    }));
}
