import { Router } from "express";
import * as resumeController from "../controllers/resumeController.js";
import * as resumeAnalysisController from "../controllers/resumeAnalysisController.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorize } from "../middleware/authorize.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { uploadResumeFile, validateUploadedFile } from "../middleware/uploadResume.js";

const router = Router();

/**
 * Candidate resume routes
 */

// POST /api/candidates/me/resumes
router.post(
  "/",
  authenticate,
  authorize("CANDIDATE"),
  uploadResumeFile,
  validateUploadedFile,
  asyncHandler(resumeController.uploadResume)
);

// GET /api/candidates/me/resumes
router.get(
  "/",
  authenticate,
  authorize("CANDIDATE"),
  asyncHandler(resumeController.getCandidateResumes)
);

// POST /api/candidates/me/resumes/:id/analyze
router.post(
  "/:id/analyze",
  authenticate,
  authorize("CANDIDATE"),
  asyncHandler(resumeAnalysisController.analyzeResume)
);

// GET /api/candidates/me/resumes/:id/analysis
router.get(
  "/:id/analysis",
  authenticate,
  authorize("CANDIDATE"),
  asyncHandler(resumeAnalysisController.getResumeAnalysis)
);

// PATCH /api/candidates/me/resumes/:id/analysis
router.patch(
  "/:id/analysis",
  authenticate,
  authorize("CANDIDATE"),
  asyncHandler(resumeAnalysisController.updateResumeAnalysis)
);

// POST /api/candidates/me/resumes/:id/analysis/confirm-skills
router.post(
  "/:id/analysis/confirm-skills",
  authenticate,
  authorize("CANDIDATE"),
  asyncHandler(resumeAnalysisController.confirmResumeSkills)
);

// GET /api/candidates/me/resumes/:id/file
router.get(
  "/:id/file",
  authenticate,
  authorize("CANDIDATE"),
  asyncHandler(resumeController.downloadCandidateResume)
);

// GET /api/candidates/me/resumes/:id
router.get(
  "/:id",
  authenticate,
  authorize("CANDIDATE"),
  asyncHandler(resumeController.getResume)
);

// DELETE /api/candidates/me/resumes/:id
router.delete(
  "/:id",
  authenticate,
  authorize("CANDIDATE"),
  asyncHandler(resumeController.deleteResume)
);

export default router;