import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import request from "supertest";

vi.mock("../utils/prismaClient.js", () => ({
  prisma: {
    candidateProfile: { findUnique: vi.fn() },
    resume: { create: vi.fn(), update: vi.fn() },
  },
}));

vi.mock("../utils/fileStorage.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../utils/fileStorage.js")>();
  return {
    ...actual,
    saveResumeFile: vi.fn().mockResolvedValue("/uploads/resumes/res-1.pdf"),
  };
});

import { prisma } from "../utils/prismaClient.js";
import { generateAccessToken } from "../utils/jwt.js";

function mockFn<T extends (...args: never[]) => unknown>(fn: T) {
  return fn as unknown as ReturnType<typeof vi.fn>;
}

const CANDIDATE_USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CANDIDATE_PROFILE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const RECRUITER_USER_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

describe("POST /api/candidates/me/resumes — multipart upload regression", () => {
  let app: import("express").Application;

  beforeAll(async () => {
    const { createApp } = await import("../app.js");
    app = createApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated requests with 401", async () => {
    const res = await request(app)
      .post("/api/candidates/me/resumes")
      .attach("resume", Buffer.from("%PDF-1.4\n%test"), {
        filename: "cv.pdf",
        contentType: "application/pdf",
      });

    expect(res.status).toBe(401);
  });

  it("rejects non-CANDIDATE roles with 403", async () => {
    const token = generateAccessToken(RECRUITER_USER_ID, "RECRUITER");
    const res = await request(app)
      .post("/api/candidates/me/resumes")
      .set("Authorization", `Bearer ${token}`)
      .attach("resume", Buffer.from("%PDF-1.4\n%test"), {
        filename: "cv.pdf",
        contentType: "application/pdf",
      });

    expect(res.status).toBe(403);
  });

  it("returns 400 'No file provided' when no file is attached (e.g. wrong Content-Type or missing field)", async () => {
    const token = generateAccessToken(CANDIDATE_USER_ID, "CANDIDATE");
    const res = await request(app)
      .post("/api/candidates/me/resumes")
      .set("Authorization", `Bearer ${token}`)
      .send({ resume: {} });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("No file provided");
  });

  it("rejects non-PDF files with 400 'File must be a PDF'", async () => {
    const token = generateAccessToken(CANDIDATE_USER_ID, "CANDIDATE");
    const res = await request(app)
      .post("/api/candidates/me/resumes")
      .set("Authorization", `Bearer ${token}`)
      .attach("resume", Buffer.from("plain text resume"), {
        filename: "cv.txt",
        contentType: "text/plain",
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("File must be a PDF");
  });

  it("rejects oversized PDF files (> 5MB) with 400", async () => {
    const token = generateAccessToken(CANDIDATE_USER_ID, "CANDIDATE");
    const oversized = Buffer.alloc(5 * 1024 * 1024 + 1, 0x20);
    const res = await request(app)
      .post("/api/candidates/me/resumes")
      .set("Authorization", `Bearer ${token}`)
      .attach("resume", oversized, {
        filename: "huge.pdf",
        contentType: "application/pdf",
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toContain("5MB");
  });

  it("accepts a valid multipart PDF upload under 'resume' and returns 201", async () => {
    const now = new Date();
    mockFn(prisma.candidateProfile.findUnique).mockResolvedValueOnce({
      id: CANDIDATE_PROFILE_ID,
    });
    mockFn(prisma.resume.create).mockResolvedValueOnce({
      id: "res-1",
      candidateId: CANDIDATE_PROFILE_ID,
      fileName: "cv.pdf",
      fileUrl: "",
      createdAt: now,
    });
    mockFn(prisma.resume.update).mockResolvedValueOnce({
      id: "res-1",
      candidateId: CANDIDATE_PROFILE_ID,
      fileName: "cv.pdf",
      fileUrl: "/uploads/resumes/res-1.pdf",
      createdAt: now,
    });

    const token = generateAccessToken(CANDIDATE_USER_ID, "CANDIDATE");
    const res = await request(app)
      .post("/api/candidates/me/resumes")
      .set("Authorization", `Bearer ${token}`)
      .attach("resume", Buffer.from("%PDF-1.4\n%valid-pdf"), {
        filename: "cv.pdf",
        contentType: "application/pdf",
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.fileName).toBe("cv.pdf");
  });
});
