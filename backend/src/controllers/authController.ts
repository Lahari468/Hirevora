import { AsyncController } from "../types/index.js";
import { registerSchema, loginSchema } from "../validators/authValidator.js";
import * as authService from "../services/authService.js";
import { created, ok } from "../utils/response.js";
import { verifyRefreshToken } from "../utils/jwt.js";
import { env, getRefreshCookieOptions } from "../config/env.js";

const REFRESH_TOKEN_COOKIE_NAME = "refreshToken";

const getCookieValue = (cookieHeader: string | undefined, name: string): string | null => {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [rawKey, ...rawVal] = part.trim().split("=");
    if (rawKey === name) {
      return decodeURIComponent(rawVal.join("="));
    }
  }
  return null;
};
const COOKIE_OPTIONS = getRefreshCookieOptions(env);

/**
 * POST /api/auth/register
 * Register a new candidate or recruiter
 */
export const register: AsyncController = async (req, res) => {
  const data = registerSchema.parse(req.body);

  let result;
  if (data.role === "CANDIDATE") {
    result = await authService.registerCandidate(data);
  } else if (data.role === "RECRUITER") {
    result = await authService.registerRecruiter(data);
  } else {
    res.status(400).json({
      success: false,
      message: "Invalid registration role",
    });
    return;
  }

  res.cookie(REFRESH_TOKEN_COOKIE_NAME, result.refreshToken, COOKIE_OPTIONS);

  const message =
    data.role === "RECRUITER"
      ? "Recruiter registered successfully"
      : "Registration successful";

  created(res, message, {
    user: result.user,
    ...(data.role === "RECRUITER" && { company: (result as any).company }),
    accessToken: result.accessToken,
  });
};

/**
 * POST /api/auth/login
 * Login user and return access token
 */
export const login: AsyncController = async (req, res) => {
  const data = loginSchema.parse(req.body);
  const result = await authService.login(data);

  res.cookie(REFRESH_TOKEN_COOKIE_NAME, result.refreshToken, COOKIE_OPTIONS);

  ok(res, "Login successful", {
    user: result.user,
    accessToken: result.accessToken,
  });
};

/** POST /api/auth/demo-session — role-limited, read-only public demo access. */
export const demoSession: AsyncController = async (req, res) => {
  const role = req.body?.role;
  if (role !== "CANDIDATE" && role !== "RECRUITER") {
    res.status(400).json({ success: false, message: "Choose a Candidate or Recruiter demo." });
    return;
  }
  const result = await authService.createDemoSession(role);
  res.cookie(REFRESH_TOKEN_COOKIE_NAME, result.refreshToken, COOKIE_OPTIONS);
  ok(res, "Read-only demo session started", {
    user: result.user,
    accessToken: result.accessToken,
  });
};

/**
 * POST /api/auth/refresh
 * Refresh the access token using refresh token from cookie
 */
export const refresh: AsyncController = async (req, res) => {
  const token = getCookieValue(req.headers.cookie, REFRESH_TOKEN_COOKIE_NAME);
  const decoded = token ? verifyRefreshToken(token) : null;

  if (!decoded) {
    res.status(401).json({
      success: false,
      message: "Invalid or expired refresh token",
    });
    return;
  }

  const result = await authService.refreshAccessToken(decoded.sub);

  ok(res, "Token refreshed", {
    accessToken: result.accessToken,
  });
};

/**
 * POST /api/auth/logout
 * Logout user by clearing refresh token cookie
 */
export const logout: AsyncController = async (_req, res) => {
  const { maxAge: _maxAge, ...clearOptions } = COOKIE_OPTIONS;
  res.clearCookie(REFRESH_TOKEN_COOKIE_NAME, clearOptions);

  ok(res, "Logged out successfully");
};

/**
 * GET /api/auth/me
 * Get current authenticated user
 */
export const getCurrentUser: AsyncController = async (req, res) => {
  if (!req.user) {
    res.status(401).json({
      success: false,
      message: "Authentication required",
    });
    return;
  }

  const user = await authService.getCurrentUser(req.user.id);

  ok(res, "Current user retrieved", user);
};
