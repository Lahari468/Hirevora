import path from "path";
import fs from "fs/promises";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const UPLOADS_DIR = path.resolve(__dirname, "../../uploads/resumes");
const RESUME_URL_PREFIX = "/uploads/resumes/";
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

/**
 * Resolve a stored resume fileUrl to a canonical path strictly inside UPLOADS_DIR.
 * Returns null if the URL is not a valid local resume path or attempts traversal.
 */
export const resolveSafeResumePath = (fileUrl: string): string | null => {
  if (!fileUrl || !fileUrl.startsWith(RESUME_URL_PREFIX)) {
    return null;
  }

  const relativePart = fileUrl.slice(RESUME_URL_PREFIX.length);
  if (
    !relativePart ||
    relativePart.includes("/") ||
    relativePart.includes("\\") ||
    relativePart.includes("..") ||
    path.basename(relativePart) !== relativePart
  ) {
    return null;
  }

  const resolved = path.resolve(UPLOADS_DIR, relativePart);
  if (!resolved.startsWith(`${UPLOADS_DIR}${path.sep}`)) {
    return null;
  }

  return resolved;
};

/**
 * Verify a resume file exists on disk at a safe canonical path inside UPLOADS_DIR.
 * Returns the canonical file path, or null if invalid or missing.
 */
export const getExistingResumeFilePath = async (
  fileUrl: string
): Promise<string | null> => {
  const safePath = resolveSafeResumePath(fileUrl);
  if (!safePath) {
    return null;
  }

  try {
    const stat = await fs.stat(safePath);
    if (!stat.isFile()) {
      return null;
    }
    return safePath;
  } catch {
    return null;
  }
};

/**
 * Ensure uploads directory exists
 */
export const ensureUploadsDir = async (): Promise<void> => {
  try {
    await fs.mkdir(UPLOADS_DIR, { recursive: true });
  } catch (err) {
    console.error("Failed to create uploads directory:", err);
  }
};

/**
 * Save resume file
 */
export const saveResumeFile = async (
  resumeId: string,
  buffer: Buffer,
  _originalName: string
): Promise<string> => {
  await ensureUploadsDir();

  const safeId = path.basename(resumeId).replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId) {
    throw new Error("Invalid resume identifier");
  }

  const fileName = `${safeId}.pdf`;
  const filePath = path.resolve(UPLOADS_DIR, fileName);
  if (!filePath.startsWith(`${UPLOADS_DIR}${path.sep}`)) {
    throw new Error("Invalid resume storage path");
  }

  await fs.writeFile(filePath, buffer);

  return `${RESUME_URL_PREFIX}${fileName}`;
};

/**
 * Delete resume file
 */
export const deleteResumeFile = async (fileUrl: string): Promise<void> => {
  try {
    const filePath = resolveSafeResumePath(fileUrl);
    if (!filePath) {
      return;
    }

    await fs.unlink(filePath);
  } catch (err) {
    console.error("Failed to delete resume file:", err);
  }
};

/**
 * Validate file
 */
export const validateResumeFile = (
  file: Express.Multer.File | undefined
): string => {
  if (!file) {
    return "No file provided";
  }

  if (file.mimetype !== "application/pdf") {
    return "File must be a PDF";
  }

  if (file.size > MAX_FILE_SIZE) {
    return `File size must not exceed ${MAX_FILE_SIZE / (1024 * 1024)}MB`;
  }

  return "";
};