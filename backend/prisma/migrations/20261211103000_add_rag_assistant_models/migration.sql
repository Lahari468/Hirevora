-- Phase 31.1: Additive RAG Document Chunks & Assistant Conversation tables
-- (Reuses existing pgvector extension enabled in 20261209102000_add_pgvector_embeddings_and_job_skill_required)

CREATE TABLE "RagDocumentChunk" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "ownerUserId" UUID,
    "chunkIndex" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "metadata" JSONB,
    "sourceHash" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "dimensions" INTEGER NOT NULL DEFAULT 768,
    "embedding" vector(768) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RagDocumentChunk_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AssistantConversation" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "userId" UUID NOT NULL,
    "role" "UserRole" NOT NULL,
    "title" TEXT NOT NULL,
    "contextType" TEXT,
    "contextId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssistantConversation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AssistantMessage" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "conversationId" UUID NOT NULL,
    "sender" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "citations" JSONB,
    "insufficientContext" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantMessage_pkey" PRIMARY KEY ("id")
);

-- Indexes & Unique Constraints
CREATE UNIQUE INDEX "RagDocumentChunk_sourceType_sourceId_chunkIndex_key"
    ON "RagDocumentChunk"("sourceType", "sourceId", "chunkIndex");
CREATE INDEX "RagDocumentChunk_sourceType_sourceId_idx"
    ON "RagDocumentChunk"("sourceType", "sourceId");
CREATE INDEX "RagDocumentChunk_ownerUserId_idx"
    ON "RagDocumentChunk"("ownerUserId");
CREATE INDEX "RagDocumentChunk_sourceHash_idx"
    ON "RagDocumentChunk"("sourceHash");
CREATE INDEX "RagDocumentChunk_embedding_cosine_idx"
    ON "RagDocumentChunk" USING hnsw ("embedding" vector_cosine_ops);

CREATE INDEX "AssistantConversation_userId_updatedAt_idx"
    ON "AssistantConversation"("userId", "updatedAt");
CREATE INDEX "AssistantMessage_conversationId_createdAt_idx"
    ON "AssistantMessage"("conversationId", "createdAt");

-- Foreign Keys
ALTER TABLE "RagDocumentChunk"
    ADD CONSTRAINT "RagDocumentChunk_ownerUserId_fkey"
    FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AssistantConversation"
    ADD CONSTRAINT "AssistantConversation_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AssistantMessage"
    ADD CONSTRAINT "AssistantMessage_conversationId_fkey"
    FOREIGN KEY ("conversationId") REFERENCES "AssistantConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
