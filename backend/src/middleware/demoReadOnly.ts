import { NextFunction, Request, Response } from "express";
import { verifyAccessToken } from "../utils/jwt.js";
import { sendError } from "../utils/response.js";

const SAFE_POST_PATHS = new Set([
  "/auth/demo-session",
  "/auth/refresh",
  "/auth/logout",
]);

/** Public demo JWTs can read role-scoped records, but cannot mutate any API data. */
export const demoReadOnly = (req: Request, res: Response, next: NextFunction): void => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    next();
    return;
  }

  if (req.method === "POST" && SAFE_POST_PATHS.has(req.path)) {
    next();
    return;
  }

  const authorization = req.headers.authorization;
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : null;
  const decoded = token ? verifyAccessToken(token) : null;
  if (!decoded?.demoNamespace) {
    next();
    return;
  }

  sendError(res, 403, "DEMO_READ_ONLY", "Demo accounts are read-only. Sign up for an account to make changes.");
};
