import { AsyncController } from "../types/index.js";
import { ok } from "../utils/response.js";
import { recommendationQuerySchema } from "../validators/recommendationValidator.js";
import * as recommendationService from "../services/recommendationService.js";
import { z } from "zod";

const jobIdParamSchema = z.object({
  jobId: z.string().uuid("Invalid job ID format"),
});

/**
 * GET /api/candidates/me/recommended-jobs
 */
export const getRecommendedJobs: AsyncController = async (req, res) => {
  if (!req.user) {
    res.status(401).json({ success: false, message: "Authentication required" });
    return;
  }

  const query = recommendationQuerySchema.parse(req.query);
  const result = await recommendationService.getRecommendedJobsForCandidate(
    req.user.id,
    query,
    { readOnly: Boolean(req.user.demoNamespace) }
  );

  ok(res, "Recommended jobs retrieved", result);
};

/**
 * GET /api/recruiters/jobs/:jobId/recommended-candidates
 */
export const getRecommendedCandidates: AsyncController = async (req, res) => {
  if (!req.user) {
    res.status(401).json({ success: false, message: "Authentication required" });
    return;
  }

  const { jobId } = jobIdParamSchema.parse(req.params);
  const query = recommendationQuerySchema.parse(req.query);
  const result = await recommendationService.getRecommendedCandidatesForJob(
    jobId,
    req.user.id,
    query,
    { readOnly: Boolean(req.user.demoNamespace) }
  );

  ok(res, "Recommended candidates retrieved", result);
};
