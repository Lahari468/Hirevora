import { describe, it, expect } from "vitest";
import request from "supertest";
import {
  getAllowedCorsOrigins,
  getRefreshCookieOptions,
  parseEnv,
} from "./env.js";
import { createApp } from "../app.js";

const VALID_SECRET = "a_very_strong_random_secret_with_at_least_32_characters";

describe("Deployment Hardening — Env, Cookies & CORS", () => {
  it("rejects SameSite=none without Secure=true and allows it with Secure=true", () => {
    const insecureNone = parseEnv({
      NODE_ENV: "development",
      JWT_SECRET: VALID_SECRET,
      JWT_REFRESH_SECRET: VALID_SECRET,
      COOKIE_SAME_SITE: "none",
      COOKIE_SECURE: "false",
    });
    expect(insecureNone.success).toBe(false);

    const secureNone = parseEnv({
      NODE_ENV: "development",
      JWT_SECRET: VALID_SECRET,
      JWT_REFRESH_SECRET: VALID_SECRET,
      COOKIE_SAME_SITE: "none",
      COOKIE_SECURE: "true",
    });
    expect(secureNone.success).toBe(true);
    if (secureNone.success) {
      const opts = getRefreshCookieOptions(secureNone.data);
      expect(opts).toMatchObject({
        httpOnly: true,
        secure: true,
        sameSite: "none",
        path: "/",
      });
    }
  });

  it("rejects wildcard CORS origins, local storage in production, missing DATABASE_URL, and placeholder secrets", () => {
    const wildcardCors = parseEnv({
      NODE_ENV: "development",
      JWT_SECRET: VALID_SECRET,
      JWT_REFRESH_SECRET: VALID_SECRET,
      CORS_ORIGINS: "*",
    });
    expect(wildcardCors.success).toBe(false);

    const prodLocalStorage = parseEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://user:pass@db.example.com:5432/hirevora",
      FRONTEND_URL: "https://app.hirevora.com",
      JWT_SECRET: VALID_SECRET,
      JWT_REFRESH_SECRET: VALID_SECRET,
      STORAGE_PROVIDER: "local",
    });
    expect(prodLocalStorage.success).toBe(false);

    const prodPlaceholderJwt = parseEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://user:pass@db.example.com:5432/hirevora",
      FRONTEND_URL: "https://app.hirevora.com",
      JWT_SECRET: "your_secret_key_here_minimum_32_characters_change_this_in_production",
      JWT_REFRESH_SECRET: VALID_SECRET,
      STORAGE_PROVIDER: "s3",
      S3_BUCKET: "hirevora-private",
      S3_ACCESS_KEY_ID: "key",
      S3_SECRET_ACCESS_KEY: "secret",
    });
    expect(prodPlaceholderJwt.success).toBe(false);

    const prodValid = parseEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://user:pass@db.example.com:5432/hirevora",
      FRONTEND_URL: "https://app.hirevora.com",
      CORS_ORIGINS: "https://admin.hirevora.com, https://app.hirevora.com/",
      JWT_SECRET: VALID_SECRET,
      JWT_REFRESH_SECRET: VALID_SECRET,
      COOKIE_SAME_SITE: "none",
      STORAGE_PROVIDER: "s3",
      S3_BUCKET: "hirevora-private",
      S3_ACCESS_KEY_ID: "key",
      S3_SECRET_ACCESS_KEY: "secret",
      AI_PROVIDER: "gemini",
      AI_API_KEY: "test-key",
    });
    expect(prodValid.success).toBe(true);
    if (prodValid.success) {
      expect(getAllowedCorsOrigins(prodValid.data)).toEqual([
        "https://app.hirevora.com",
        "https://admin.hirevora.com",
      ]);
      expect(getRefreshCookieOptions(prodValid.data).secure).toBe(true);
    }
  });

  it("enforces explicit CORS origins on preflight and clears refreshToken cookie with matching attributes on logout", async () => {
    const app = createApp();

    const allowedPreflight = await request(app)
      .options("/api/health")
      .set("Origin", "http://localhost:5173")
      .set("Access-Control-Request-Method", "GET");
    expect(allowedPreflight.status).toBe(200);
    expect(allowedPreflight.headers["access-control-allow-origin"]).toBe(
      "http://localhost:5173"
    );
    expect(allowedPreflight.headers["access-control-allow-credentials"]).toBe(
      "true"
    );

    const disallowed = await request(app)
      .get("/health")
      .set("Origin", "https://untrusted.example.com");
    expect(disallowed.headers["access-control-allow-origin"]).toBeUndefined();

    const logoutRes = await request(app).post("/api/auth/logout");
    expect(logoutRes.status).toBe(200);
    const setCookieHeader = logoutRes.headers["set-cookie"]?.[0] ?? "";
    expect(setCookieHeader).toContain("refreshToken=;");
    expect(setCookieHeader).toContain("HttpOnly");
    expect(setCookieHeader).toContain("Path=/");
    expect(setCookieHeader).toMatch(/SameSite=Strict/i);
  });
});
