import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import request from "supertest";

/**
 * Regression test for the Phase 26 CRITICAL fix: resumes used to be served
 * from an unauthenticated static route (app.use("/uploads", express.static(...))).
 *
 * Unlike a naive 404 check against a nonexistent file (which passes even if
 * express.static is still mounted), this test writes a real file inside
 * backend/uploads/resumes/ and verifies that GET /uploads/resumes/<file>
 * still returns 404 and never exposes file contents.
 */
vi.mock("./utils/prismaClient.js", () => ({ prisma: {} }));

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOADS_ROOT = path.resolve(__dirname, "../uploads");
const UPLOADS_RESUMES_DIR = path.join(UPLOADS_ROOT, "resumes");
const PROBE_FILENAME = "__uploads_exposure_probe__.pdf";
const PROBE_PATH = path.join(UPLOADS_RESUMES_DIR, PROBE_FILENAME);

describe("app — public /uploads exposure regression (CRITICAL)", () => {
  let app: import("express").Application;
  let uploadsExistedBefore = true;

  beforeAll(async () => {
    try {
      await fs.access(UPLOADS_ROOT);
    } catch {
      uploadsExistedBefore = false;
    }

    await fs.mkdir(UPLOADS_RESUMES_DIR, { recursive: true });
    await fs.writeFile(PROBE_PATH, "%PDF-1.4\n%test-probe\n");

    const { createApp } = await import("./app.js");
    app = createApp();
  });

  afterAll(async () => {
    await fs.rm(PROBE_PATH, { force: true });
    if (!uploadsExistedBefore) {
      await fs.rmdir(UPLOADS_RESUMES_DIR).catch(() => undefined);
      await fs.rmdir(UPLOADS_ROOT).catch(() => undefined);
    }
  });

  it("does NOT serve an existing file from /uploads/resumes/ (unauthenticated static exposure removed)", async () => {
    const res = await request(app).get(`/uploads/resumes/${PROBE_FILENAME}`);
    expect(res.status).toBe(404);
    expect(res.text).not.toContain("%PDF-1.4");
  });

  it("does not serve arbitrary paths under /uploads either", async () => {
    const res = await request(app).get("/uploads/whatever-else.txt");
    expect(res.status).toBe(404);
  });

  it("the health endpoint still works (sanity check that the app itself is wired correctly)", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
  });
});
