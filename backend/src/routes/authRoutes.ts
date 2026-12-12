import { Router, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import * as authController from "../controllers/authController.js";
import { CONSTANTS } from "../config/constants.js";
import { authenticate } from "../middleware/authenticate.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { sendError } from "../utils/response.js";

const router = Router();

const authRateLimitHandler = (_req: Request, res: Response): void => {
  sendError(
    res,
    429,
    "TOO_MANY_REQUESTS",
    "Too many authentication attempts, please try again later."
  );
};

const registerLimiter = rateLimit({
  windowMs: CONSTANTS.AUTH_RATE_LIMIT_WINDOW_MS,
  max: CONSTANTS.AUTH_REGISTER_MAX_REQUESTS,
  standardHeaders: true,
  legacyHeaders: false,
  handler: authRateLimitHandler,
});

const loginLimiter = rateLimit({
  windowMs: CONSTANTS.AUTH_RATE_LIMIT_WINDOW_MS,
  max: CONSTANTS.AUTH_LOGIN_MAX_REQUESTS,
  standardHeaders: true,
  legacyHeaders: false,
  handler: authRateLimitHandler,
});

const demoSessionLimiter = rateLimit({
  windowMs: CONSTANTS.AUTH_RATE_LIMIT_WINDOW_MS,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: authRateLimitHandler,
});

/**
 * Auth routes
 */

router.post("/register", registerLimiter, asyncHandler(authController.register));

router.post("/login", loginLimiter, asyncHandler(authController.login));

router.post("/demo-session", demoSessionLimiter, asyncHandler(authController.demoSession));

router.post("/refresh", asyncHandler(authController.refresh));

router.post("/logout", asyncHandler(authController.logout));

router.get("/me", authenticate, asyncHandler(authController.getCurrentUser));

export default router;
