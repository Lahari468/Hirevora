import { Router } from "express";
import * as recruiterController from "../controllers/recruiterController.js";
import * as recruiterDashboardController from "../controllers/recruiterDashboardController.js";
import * as recommendationController from "../controllers/recommendationController.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorize } from "../middleware/authorize.js";
import { asyncHandler } from "../middleware/errorHandler.js";

const router = Router();

/**
 * Recruiter profile routes
 */

// GET /api/recruiters/me
router.get(
  "/me",
  authenticate,
  authorize("RECRUITER"),
  asyncHandler(recruiterController.getMyProfile)
);

// PUT /api/recruiters/me
router.put(
  "/me",
  authenticate,
  authorize("RECRUITER"),
  asyncHandler(recruiterController.updateMyProfile)
);

/**
 * Recruiter dashboard routes (specific before generic)
 */

// GET /api/recruiters/dashboard
router.get(
  "/dashboard",
  authenticate,
  authorize("RECRUITER"),
  asyncHandler(recruiterDashboardController.getRecruiterDashboard)
);

// GET /api/recruiters/applications
router.get(
  "/applications",
  authenticate,
  authorize("RECRUITER"),
  asyncHandler(recruiterDashboardController.listRecruiterApplications)
);

// GET /api/recruiters/jobs/:jobId/applications
router.get(
  "/jobs/:jobId/applications",
  authenticate,
  authorize("RECRUITER"),
  asyncHandler(recruiterDashboardController.listJobApplications)
);

// GET /api/recruiters/jobs/:jobId/recommended-candidates
router.get(
  "/jobs/:jobId/recommended-candidates",
  authenticate,
  authorize("RECRUITER"),
  asyncHandler(recommendationController.getRecommendedCandidates)
);

export default router;