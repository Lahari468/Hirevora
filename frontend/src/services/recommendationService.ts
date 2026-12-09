import { apiUtils } from "./api.js";
import type {
  PaginatedResult,
  RecommendedJobItem,
  RecruiterRecommendedCandidatesResult,
} from "../types/index.js";

export const recommendationService = {
  getRecommendedJobs: (params?: { page?: number; limit?: number }) =>
    apiUtils.get<PaginatedResult<RecommendedJobItem>>(
      "/api/candidates/me/recommended-jobs",
      { params }
    ),

  getRecommendedCandidates: (
    jobId: string,
    params?: { page?: number; limit?: number }
  ) =>
    apiUtils.get<RecruiterRecommendedCandidatesResult>(
      `/api/recruiters/jobs/${jobId}/recommended-candidates`,
      { params }
    ),
};
