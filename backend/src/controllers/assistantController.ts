import { UserRole } from "@prisma/client";
import { AsyncController, AuthorizationError } from "../types/index.js";
import { ok } from "../utils/response.js";
import {
  assistantChatSchema,
  conversationIdParamSchema,
  conversationListQuerySchema,
  reindexDocsSchema,
} from "../validators/assistantValidator.js";
import * as ragAssistantService from "../services/ragAssistantService.js";
import * as ragIngestionService from "../services/ragIngestionService.js";

function parseUserRole(role: string): UserRole {
  if (role === "CANDIDATE" || role === "RECRUITER" || role === "ADMIN") {
    return role;
  }
  throw new AuthorizationError("Unsupported user role");
}

/**
 * POST /api/assistant/chat
 */
export const chat: AsyncController = async (req, res) => {
  if (!req.user) {
    res.status(401).json({ success: false, message: "Authentication required" });
    return;
  }

  const body = assistantChatSchema.parse(req.body);
  const result = await ragAssistantService.sendAssistantMessage({
    userId: req.user.id,
    role: parseUserRole(req.user.role),
    message: body.message,
    conversationId: body.conversationId,
    contextType: body.contextType,
    contextId: body.contextId,
  });

  ok(res, "Assistant response generated", result);
};

/**
 * GET /api/assistant/conversations
 */
export const listConversations: AsyncController = async (req, res) => {
  if (!req.user) {
    res.status(401).json({ success: false, message: "Authentication required" });
    return;
  }

  const query = conversationListQuerySchema.parse(req.query);
  const result = await ragAssistantService.listAssistantConversations(
    req.user.id,
    parseUserRole(req.user.role),
    query
  );

  ok(res, "Conversations retrieved", result);
};

/**
 * GET /api/assistant/conversations/:id
 */
export const getConversation: AsyncController = async (req, res) => {
  if (!req.user) {
    res.status(401).json({ success: false, message: "Authentication required" });
    return;
  }

  const { id } = conversationIdParamSchema.parse(req.params);
  const result = await ragAssistantService.getAssistantConversation(
    id,
    req.user.id,
    parseUserRole(req.user.role)
  );

  ok(res, "Conversation retrieved", result);
};

/**
 * DELETE /api/assistant/conversations/:id
 */
export const deleteConversation: AsyncController = async (req, res) => {
  if (!req.user) {
    res.status(401).json({ success: false, message: "Authentication required" });
    return;
  }

  const { id } = conversationIdParamSchema.parse(req.params);
  await ragAssistantService.deleteAssistantConversation(
    id,
    req.user.id,
    parseUserRole(req.user.role)
  );

  ok(res, "Conversation deleted");
};

/**
 * POST /api/assistant/docs/reindex (ADMIN only, allowlisted docs only)
 */
export const reindexPlatformDocs: AsyncController = async (req, res) => {
  if (!req.user) {
    res.status(401).json({ success: false, message: "Authentication required" });
    return;
  }

  const body = reindexDocsSchema.parse(req.body ?? {});
  const results = body.docKeys
    ? await Promise.all(
        body.docKeys.map((key) =>
          ragIngestionService.syncAllowlistedPlatformDoc(key)
        )
      )
    : await ragIngestionService.syncAllAllowlistedPlatformDocs();

  ok(res, "Platform documentation reindexed", { results });
};
