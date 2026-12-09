import path from "path";
import { AsyncController } from "../types/index.js";
import * as resumeService from "../services/resumeService.js";
import { resumeIdSchema } from "../validators/resumeValidator.js";
import { created, ok } from "../utils/response.js";

const sendResumePdf = (
  req: Parameters<AsyncController>[0],
  res: Parameters<AsyncController>[1],
  payload: resumeService.ResumeFilePayload
): Promise<void> => {
  const { stream, contentLength, fileName } = payload;
  const safeName =
    path.basename(fileName).replace(/["\r\n\\;]/g, "_").trim() || "resume.pdf";
  const encodedName = encodeURIComponent(safeName);

  res.setHeader("Content-Type", "application/pdf");
  if (contentLength !== undefined) {
    res.setHeader("Content-Length", String(contentLength));
  }
  res.setHeader(
    "Content-Disposition",
    `inline; filename="${safeName}"; filename*=UTF-8''${encodedName}`
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");

  return new Promise<void>((resolve, reject) => {
    const cleanup = (): void => {
      if (!stream.destroyed) {
        stream.destroy();
      }
    };

    req.on("close", cleanup);

    stream.on("error", (err) => {
      req.off("close", cleanup);
      if (!res.headersSent) {
        reject(err);
        return;
      }
      res.destroy();
      resolve();
    });

    res.on("finish", () => {
      req.off("close", cleanup);
      resolve();
    });

    stream.pipe(res);
  });
};

/**
 * POST /api/candidates/me/resumes
 * Upload a resume (candidate only)
 */
export const uploadResume: AsyncController = async (req, res) => {
  if (!req.user) {
    res.status(401).json({
      success: false,
      message: "Authentication required",
    });
    return;
  }

  if (!req.file) {
    res.status(400).json({
      success: false,
      message: "No file provided",
    });
    return;
  }

  const resume = await resumeService.uploadResume(req.user.id, req.file);

  created(res, "Resume uploaded successfully", resume);
};

/**
 * GET /api/candidates/me/resumes
 * Get candidate's resumes
 */
export const getCandidateResumes: AsyncController = async (req, res) => {
  if (!req.user) {
    res.status(401).json({
      success: false,
      message: "Authentication required",
    });
    return;
  }

  const resumes = await resumeService.getCandidateResumes(req.user.id);

  ok(res, "Resumes retrieved", resumes);
};

/**
 * GET /api/candidates/me/resumes/:id
 * Get single resume
 */
export const getResume: AsyncController = async (req, res) => {
  if (!req.user) {
    res.status(401).json({
      success: false,
      message: "Authentication required",
    });
    return;
  }

  const { id } = req.params;
  const resume = await resumeService.getCandidateResume(id, req.user.id);

  ok(res, "Resume retrieved", resume);
};

/**
 * DELETE /api/candidates/me/resumes/:id
 * Delete resume
 */
export const deleteResume: AsyncController = async (req, res) => {
  if (!req.user) {
    res.status(401).json({
      success: false,
      message: "Authentication required",
    });
    return;
  }

  const { id } = req.params;
  await resumeService.deleteResume(id, req.user.id);

  ok(res, "Resume deleted successfully");
};

/**
 * GET /api/candidates/me/resumes/:id/file
 * Download/view candidate's own resume PDF (authenticated & owner-verified)
 */
export const downloadCandidateResume: AsyncController = async (req, res) => {
  if (!req.user) {
    res.status(401).json({
      success: false,
      message: "Authentication required",
    });
    return;
  }

  const { id } = resumeIdSchema.parse({ id: req.params.id });
  const payload = await resumeService.getCandidateResumeFile(id, req.user.id);

  await sendResumePdf(req, res, payload);
};

/**
 * GET /api/recruiters/resumes/:id
 * Get resume as recruiter (if authorized through applications)
 */
export const getRecruiterResume: AsyncController = async (req, res) => {
  if (!req.user) {
    res.status(401).json({
      success: false,
      message: "Authentication required",
    });
    return;
  }

  const { id } = req.params;
  const resume = await resumeService.getRecruiterResumeAccess(id, req.user.id);

  ok(res, "Resume retrieved", resume);
};

/**
 * GET /api/recruiters/resumes/:id/file
 * Download/view candidate resume PDF as an authorized recruiter
 */
export const downloadRecruiterResume: AsyncController = async (req, res) => {
  if (!req.user) {
    res.status(401).json({
      success: false,
      message: "Authentication required",
    });
    return;
  }

  const { id } = resumeIdSchema.parse({ id: req.params.id });
  const payload = await resumeService.getRecruiterResumeFile(id, req.user.id);

  await sendResumePdf(req, res, payload);
};