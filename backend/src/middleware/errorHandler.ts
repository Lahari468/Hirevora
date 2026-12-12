import { Request, Response, NextFunction } from "express";
import multer from "multer";
import { AppError } from "../types/index.js";
import { sendError } from "../utils/response.js";
import { isDevelopment } from "../config/env.js";
import { ZodError } from "zod";

function getSafeErrorDetails(error: unknown): {
  name: string;
  code?: string;
  message: string;
} {
  if (!(error instanceof Error)) {
    return { name: "UnknownError", message: "Non-Error value thrown" };
  }

  const errorWithCode = error as Error & { code?: unknown; errorCode?: unknown };
  const rawCode = errorWithCode.code ?? errorWithCode.errorCode;
  const code = typeof rawCode === "string" ? rawCode : undefined;
  const message = error.message
    .replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, "[redacted database URL]")
    .replace(/\b(password|secret|token|api[_-]?key)\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]");

  return { name: error.name, ...(code && { code }), message };
}

/**
 * Async controller wrapper - catches errors and passes to error handler
 */
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

/**
 * Centralized error handler middleware
 * Must be last middleware
 */
export const errorHandler = (
  error: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void => {
  // Handle AppError (custom errors)
  if (error instanceof AppError) {
    sendError(res, error.statusCode, error.code, error.message, error.details);
    return;
  }

  // Handle Zod validation errors
  if (error instanceof ZodError) {
    const formattedErrors = error.errors.map((err) => ({
      path: err.path.join("."),
      message: err.message,
    }));

    sendError(res, 400, "VALIDATION_ERROR", "Validation failed", {
      errors: formattedErrors,
    });
    return;
  }

  // Handle Multer upload errors (e.g. file size limit)
  if (error instanceof multer.MulterError) {
    const msg =
      error.code === "LIMIT_FILE_SIZE"
        ? "File size must not exceed 5MB"
        : error.message;
    sendError(res, 400, "VALIDATION_ERROR", msg);
    return;
  }

  // Handle generic errors
  const message = error instanceof Error ? error.message : "Internal server error";
  const isProduction = !isDevelopment;

  if (isDevelopment) {
    console.error("Error:", error);
  } else {
    console.error("[request-error]", {
      method: req.method,
      path: req.path,
      ...getSafeErrorDetails(error),
    });
  }

  sendError(
    res,
    500,
    "INTERNAL_SERVER_ERROR",
    isProduction ? "Internal server error" : message
  );
};
