import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import request from "supertest";

vi.mock("../utils/prismaClient.js", () => ({
  prisma: {
    candidateProfile: { findUnique: vi.fn() },
    resume: { findUnique: vi.fn() },
  },
}));

import { prisma } from "../utils/prismaClient.js";
import { generateAccessToken } from "../utils/jwt.js";

function mockFn<T extends (...args: never[]) => unknown>(fn: T) {
  return fn as unknown as ReturnType<typeof vi.fn>;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOADS_ROOT = path.resolve(__dirname, "../../uploads");
const UPLOADS_RESUMES_DIR = path.join(UPLOADS_ROOT, "resumes");

const RESUME_UUID = "11111111-1111-4111-8111-111111111111";
const TEST_PDF_FILENAME = `${RESUME_UUID}.pdf`;
const TEST_PDF_PATH = path.join(UPLOADS_RESUMES_DIR, TEST_PDF_FILENAME);
const TEST_PDF_CONTENT = Buffer.from("%PDF-1.4\n%hirevora-test-resume\n");

const CANDIDATE_A_USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CANDIDATE_A_PROFILE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const CANDIDATE_B_PROFILE_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const RECRUITER_A_USER_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const RECRUITER_B_USER_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

describe("Resume authenticated file download routes (Phase 26 security)", () => {
  let app: import("express").Application;
  let uploadsExistedBefore = true;

  beforeAll(async () => {
    try {
      await fs.access(UPLOADS_ROOT);
    } catch {
      uploadsExistedBefore = false;
    }

    await fs.mkdir(UPLOADS_RESUMES_DIR, { recursive: true });
    await fs.writeFile(TEST_PDF_PATH, TEST_PDF_CONTENT);

    const { createApp } = await import("../app.js");
    app = createApp();
  });

  afterAll(async () => {
    await fs.rm(TEST_PDF_PATH, { force: true });
    if (!uploadsExistedBefore) {
      await fs.rmdir(UPLOADS_RESUMES_DIR).catch(() => undefined);
      await fs.rmdir(UPLOADS_ROOT).catch(() => undefined);
    }
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("GET /api/candidates/me/resumes/:id/file", () => {
    it("rejects unauthenticated requests with 401", async () => {
      const res = await request(app).get(
        `/api/candidates/me/resumes/${RESUME_UUID}/file`
      );
      expect(res.status).toBe(401);
    });

    it("rejects non-CANDIDATE roles with 403", async () => {
      const token = generateAccessToken(RECRUITER_A_USER_ID, "RECRUITER");
      const res = await request(app)
        .get(`/api/candidates/me/resumes/${RESUME_UUID}/file`)
        .set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(403);
    });

    it("rejects malformed resume IDs with 400", async () => {
      const token = generateAccessToken(CANDIDATE_A_USER_ID, "CANDIDATE");
      const res = await request(app)
        .get("/api/candidates/me/resumes/not-a-uuid/file")
        .set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(400);
    });

    it("blocks IDOR when another candidate requests a resume they do not own", async () => {
      mockFn(prisma.candidateProfile.findUnique).mockResolvedValueOnce({
        id: CANDIDATE_A_PROFILE_ID,
      });
      mockFn(prisma.resume.findUnique).mockResolvedValueOnce({
        id: RESUME_UUID,
        candidateId: CANDIDATE_B_PROFILE_ID,
        fileName: "secret.pdf",
        fileUrl: `/uploads/resumes/${TEST_PDF_FILENAME}`,
        createdAt: new Date(),
      });

      const token = generateAccessToken(CANDIDATE_A_USER_ID, "CANDIDATE");
      const res = await request(app)
        .get(`/api/candidates/me/resumes/${RESUME_UUID}/file`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(404);
    });

    it("rejects unsafe/traversal fileUrl values stored in DB", async () => {
      mockFn(prisma.candidateProfile.findUnique).mockResolvedValueOnce({
        id: CANDIDATE_A_PROFILE_ID,
      });
      mockFn(prisma.resume.findUnique).mockResolvedValueOnce({
        id: RESUME_UUID,
        candidateId: CANDIDATE_A_PROFILE_ID,
        fileName: "resume.pdf",
        fileUrl: "/uploads/resumes/../../package.json",
        createdAt: new Date(),
      });

      const token = generateAccessToken(CANDIDATE_A_USER_ID, "CANDIDATE");
      const res = await request(app)
        .get(`/api/candidates/me/resumes/${RESUME_UUID}/file`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(404);
    });

    it("streams the PDF to the owning candidate with safe headers", async () => {
      mockFn(prisma.candidateProfile.findUnique).mockResolvedValueOnce({
        id: CANDIDATE_A_PROFILE_ID,
      });
      mockFn(prisma.resume.findUnique).mockResolvedValueOnce({
        id: RESUME_UUID,
        candidateId: CANDIDATE_A_PROFILE_ID,
        fileName: "Alice Resume.pdf",
        fileUrl: `/uploads/resumes/${TEST_PDF_FILENAME}`,
        createdAt: new Date(),
      });

      const token = generateAccessToken(CANDIDATE_A_USER_ID, "CANDIDATE");
      const res = await request(app)
        .get(`/api/candidates/me/resumes/${RESUME_UUID}/file`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toContain("application/pdf");
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(res.headers["cache-control"]).toBe("private, no-store");
      expect(res.headers["content-disposition"]).toContain('filename="Alice Resume.pdf"');
      expect(Buffer.from(res.body).equals(TEST_PDF_CONTENT)).toBe(true);
    });
  });

  describe("GET /api/recruiters/resumes/:id/file", () => {
    it("rejects unauthenticated requests with 401", async () => {
      const res = await request(app).get(
        `/api/recruiters/resumes/${RESUME_UUID}/file`
      );
      expect(res.status).toBe(401);
    });

    it("rejects non-RECRUITER roles with 403", async () => {
      const token = generateAccessToken(CANDIDATE_A_USER_ID, "CANDIDATE");
      const res = await request(app)
        .get(`/api/recruiters/resumes/${RESUME_UUID}/file`)
        .set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(403);
    });

    it("blocks cross-recruiter IDOR when recruiter has no application for that resume", async () => {
      mockFn(prisma.resume.findUnique).mockResolvedValueOnce({
        id: RESUME_UUID,
        fileName: "Alice Resume.pdf",
        fileUrl: `/uploads/resumes/${TEST_PDF_FILENAME}`,
        createdAt: new Date(),
        applications: [{ job: { recruiterId: RECRUITER_A_USER_ID } }],
      });

      const token = generateAccessToken(RECRUITER_B_USER_ID, "RECRUITER");
      const res = await request(app)
        .get(`/api/recruiters/resumes/${RESUME_UUID}/file`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(404);
    });

    it("streams the PDF to an authorized recruiter whose job received an application with this resume", async () => {
      mockFn(prisma.resume.findUnique).mockResolvedValueOnce({
        id: RESUME_UUID,
        fileName: "Alice Resume.pdf",
        fileUrl: `/uploads/resumes/${TEST_PDF_FILENAME}`,
        createdAt: new Date(),
        applications: [{ job: { recruiterId: RECRUITER_A_USER_ID } }],
      });

      const token = generateAccessToken(RECRUITER_A_USER_ID, "RECRUITER");
      const res = await request(app)
        .get(`/api/recruiters/resumes/${RESUME_UUID}/file`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toContain("application/pdf");
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(Buffer.from(res.body).equals(TEST_PDF_CONTENT)).toBe(true);
    });
  });
});
