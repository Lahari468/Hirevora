import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { AxiosAdapter } from "axios";
import { apiClient, apiUtils } from "./api.js";
import { resumeService } from "./resumeService.js";

/**
 * Phase 26 CRITICAL fix regression + Phase 29/upload multipart regression:
 * - Resumes must use authenticated API endpoints, never /uploads static paths.
 * - FormData uploads must NOT inherit the default application/json Content-Type
 *   (which causes Axios 1.x to serialize FormData as JSON and breaks Multer).
 * - Ordinary JSON requests must continue using application/json.
 */
describe("resumeService — authenticated file URL construction (Phase 26 regression)", () => {
  it("ownFileUrl() points at the authenticated candidate endpoint, not a static /uploads path", () => {
    const url = resumeService.ownFileUrl("resume-123");

    expect(url).toBe("/api/candidates/me/resumes/resume-123/file");
    expect(url).not.toContain("/uploads");
  });

  it("recruiterFileUrl() points at the authenticated recruiter endpoint, not a static /uploads path", () => {
    const url = resumeService.recruiterFileUrl("resume-456");

    expect(url).toBe("/api/recruiters/resumes/resume-456/file");
    expect(url).not.toContain("/uploads");
  });

  it("both URL builders are scoped by the actual resume id, not a shared/fixed path", () => {
    expect(resumeService.ownFileUrl("a")).not.toBe(resumeService.ownFileUrl("b"));
    expect(resumeService.recruiterFileUrl("a")).not.toBe(resumeService.recruiterFileUrl("b"));
  });
});

describe("resumeService.upload — FormData & Axios multipart handling", () => {
  const originalAdapter = apiClient.defaults.adapter;

  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
  });

  it("sends FormData with the file under 'resume', clears application/json Content-Type, and preserves Authorization", async () => {
    localStorage.setItem("accessToken", "cand-jwt-token");
    const pdfFile = new File(["%PDF-1.4\n%resume"], "my_resume.pdf", {
      type: "application/pdf",
    });

    let capturedContentType: unknown;
    let capturedAuth: unknown;
    let capturedData: unknown;
    let capturedWithCredentials: unknown;

    const adapter: AxiosAdapter = async (config) => {
      capturedContentType =
        typeof config.headers.get === "function"
          ? config.headers.get("Content-Type")
          : config.headers["Content-Type"];
      capturedAuth =
        typeof config.headers.get === "function"
          ? config.headers.get("Authorization")
          : config.headers["Authorization"];
      capturedData = config.data;
      capturedWithCredentials = config.withCredentials;

      return {
        status: 201,
        statusText: "Created",
        headers: {},
        config,
        data: {
          success: true,
          message: "Resume uploaded successfully",
          data: {
            id: "res-1",
            fileName: "my_resume.pdf",
            fileUrl: "/uploads/resumes/res-1.pdf",
            createdAt: "2026-10-01T00:00:00.000Z",
          },
        },
      };
    };
    apiClient.defaults.adapter = adapter;

    const res = await resumeService.upload(pdfFile);

    expect(res.success).toBe(true);
    expect(capturedData).toBeInstanceOf(FormData);
    const formData = capturedData as FormData;
    const uploadedEntry = formData.get("resume");
    expect(uploadedEntry).toBeInstanceOf(File);
    expect((uploadedEntry as File).name).toBe("my_resume.pdf");
    expect(capturedContentType).toBe(false);
    expect(capturedAuth).toBe("Bearer cand-jwt-token");
    expect(capturedWithCredentials).toBe(true);
  });

  it("keeps Content-Type: application/json for ordinary JSON requests", async () => {
    let capturedContentType: unknown;

    const adapter: AxiosAdapter = async (config) => {
      capturedContentType =
        typeof config.headers.get === "function"
          ? config.headers.get("Content-Type")
          : config.headers["Content-Type"];

      return {
        status: 200,
        statusText: "OK",
        headers: {},
        config,
        data: { success: true, message: "OK", data: {} },
      };
    };
    apiClient.defaults.adapter = adapter;

    await apiUtils.post("/api/jobs", { title: "Engineer" });

    expect(capturedContentType).toBe("application/json");
  });
});
