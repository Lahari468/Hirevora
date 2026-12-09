import { AsyncController } from "../types/index.js";
import { resumeIdSchema } from "../validators/resumeValidator.js";
import {
  confirmResumeSkillsSchema,
  updateResumeAnalysisSchema,
} from "../validators/resumeAnalysisValidator.js";
import * as resumeAnalysisService from "../services/resumeAnalysisService.js";
import { ok } from "../utils/response.js";

/**
 * POST /api/candidates/me/resumes/:id/analyze
 */
export const analyzeResume: AsyncController = async (req, res) => {
  if (!req.user) {
    res.status(401).json({ success: false, message: "Authentication required" });
    return;
  }

  const { id } = resumeIdSchema.parse({ id: req.params.id });
  const analysis = await resumeAnalysisService.analyzeCandidateResume(id, req.user.id);
  ok(res, "Resume analysis completed", analysis);
};

/**
 * GET /api/candidates/me/resumes/:id/analysis
 */
export const getResumeAnalysis: AsyncController = async (req, res) => {
  if (!req.user) {
    res.status(401).json({ success: false, message: "Authentication required" });
    return;
  }

  const { id } = resumeIdSchema.parse({ id: req.params.id });
  const analysis = await resumeAnalysisService.getCandidateResumeAnalysis(id, req.user.id);
  ok(res, "Resume analysis retrieved", analysis);
};

/**
 * PATCH /api/candidates/me/resumes/:id/analysis
 */
export const updateResumeAnalysis: AsyncController = async (req, res) => {
  if (!req.user) {
    res.status(401).json({ success: false, message: "Authentication required" });
    return;
  }

  const { id } = resumeIdSchema.parse({ id: req.params.id });
  const data = updateResumeAnalysisSchema.parse(req.body);
  const analysis = await resumeAnalysisService.updateCandidateResumeAnalysis(
    id,
    req.user.id,
    data
  );
  ok(res, "Resume analysis updated", analysis);
};

/**
 * POST /api/candidates/me/resumes/:id/analysis/confirm-skills
 */
export const confirmResumeSkills: AsyncController = async (req, res) => {
  if (!req.user) {
    res.status(401).json({ success: false, message: "Authentication required" });
    return;
  }

  const { id } = resumeIdSchema.parse({ id: req.params.id });
  const data = confirmResumeSkillsSchema.parse(req.body ?? {});
  const analysis = await resumeAnalysisService.confirmCandidateResumeSkills(
    id,
    req.user.id,
    data.skills
  );
  ok(res, "Skills confirmed and saved", analysis);
};

/**
 * GET /api/recruiters/resumes/:id/analysis
 */
export const getRecruiterResumeAnalysis: AsyncController = async (req, res) => {
  if (!req.user) {
    res.status(401).json({ success: false, message: "Authentication required" });
    return;
  }

  const { id } = resumeIdSchema.parse({ id: req.params.id });
  const analysis = await resumeAnalysisService.getRecruiterResumeAnalysis(id, req.user.id);
  ok(res, "Resume analysis retrieved", analysis);
};
