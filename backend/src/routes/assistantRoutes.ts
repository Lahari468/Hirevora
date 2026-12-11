import { Router, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import * as assistantController from "../controllers/assistantController.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorize } from "../middleware/authorize.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { sendError } from "../utils/response.js";

const router = Router();

const assistantRateLimitHandler = (_req: Request, res: Response): void => {
  sendError(
    res,
    429,
    "TOO_MANY_REQUESTS",
    "Too many assistant requests, please try again shortly."
  );
};

export const assistantChatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: assistantRateLimitHandler,
});

// POST /api/assistant/chat
router.post(
  "/chat",
  assistantChatLimiter,
  authenticate,
  authorize("CANDIDATE", "RECRUITER", "ADMIN"),
  asyncHandler(assistantController.chat)
);

// GET /api/assistant/conversations
router.get(
  "/conversations",
  authenticate,
  authorize("CANDIDATE", "RECRUITER", "ADMIN"),
  asyncHandler(assistantController.listConversations)
);

// GET /api/assistant/conversations/:id
router.get(
  "/conversations/:id",
  authenticate,
  authorize("CANDIDATE", "RECRUITER", "ADMIN"),
  asyncHandler(assistantController.getConversation)
);

// DELETE /api/assistant/conversations/:id
router.delete(
  "/conversations/:id",
  authenticate,
  authorize("CANDIDATE", "RECRUITER", "ADMIN"),
  asyncHandler(assistantController.deleteConversation)
);

// POST /api/assistant/docs/reindex (ADMIN only)
router.post(
  "/docs/reindex",
  authenticate,
  authorize("ADMIN"),
  asyncHandler(assistantController.reindexPlatformDocs)
);

export default router;
