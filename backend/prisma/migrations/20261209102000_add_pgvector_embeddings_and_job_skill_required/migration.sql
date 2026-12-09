-- Enable pgvector extension for semantic similarity search
CREATE EXTENSION IF NOT EXISTS vector;

-- Distinguish required vs preferred skills on JobSkill (backward-compatible default: true)
ALTER TABLE "JobSkill" ADD COLUMN IF NOT EXISTS "isRequired" BOOLEAN NOT NULL DEFAULT true;

-- CandidateEmbedding table (768-dim pgvector)
CREATE TABLE "CandidateEmbedding" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "candidateId" UUID NOT NULL,
    "embedding" vector(768) NOT NULL,
    "sourceHash" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "dimensions" INTEGER NOT NULL DEFAULT 768,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CandidateEmbedding_pkey" PRIMARY KEY ("id")
);

-- JobEmbedding table (768-dim pgvector)
CREATE TABLE "JobEmbedding" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "jobId" UUID NOT NULL,
    "embedding" vector(768) NOT NULL,
    "sourceHash" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "dimensions" INTEGER NOT NULL DEFAULT 768,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobEmbedding_pkey" PRIMARY KEY ("id")
);

-- Unique 1:1 foreign key indexes & sourceHash lookup indexes
CREATE UNIQUE INDEX "CandidateEmbedding_candidateId_key" ON "CandidateEmbedding"("candidateId");
CREATE INDEX "CandidateEmbedding_sourceHash_idx" ON "CandidateEmbedding"("sourceHash");

CREATE UNIQUE INDEX "JobEmbedding_jobId_key" ON "JobEmbedding"("jobId");
CREATE INDEX "JobEmbedding_sourceHash_idx" ON "JobEmbedding"("sourceHash");

-- HNSW cosine distance index for JobEmbedding vector similarity queries
CREATE INDEX "JobEmbedding_embedding_cosine_idx" ON "JobEmbedding" USING hnsw ("embedding" vector_cosine_ops);

-- Foreign Keys
ALTER TABLE "CandidateEmbedding"
    ADD CONSTRAINT "CandidateEmbedding_candidateId_fkey"
    FOREIGN KEY ("candidateId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "JobEmbedding"
    ADD CONSTRAINT "JobEmbedding_jobId_fkey"
    FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;
