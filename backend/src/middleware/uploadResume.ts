import multer from "multer";
import { isDevelopment } from "../config/env.js";
import { ValidationError } from "../types/index.js";
import { validateResumeFile } from "../utils/fileStorage.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
});

/**
 * Middleware to handle resume file upload
 */
export const uploadResumeFile = upload.single("resume");

/**
 * Middleware to validate uploaded resume file
 */
export const validateUploadedFile = (
  req: any,
  _res: any,
  next: any
): void => {
  if (!req.file && isDevelopment) {
    console.warn(
      `[uploadResume] Missing req.file on ${req.method} ${req.originalUrl} (content-type: ${
        req.headers?.["content-type"] ?? "none"
      })`
    );
  }
  const error = validateResumeFile(req.file);
  if (error) {
    throw new ValidationError(error);
  }
  next();
};