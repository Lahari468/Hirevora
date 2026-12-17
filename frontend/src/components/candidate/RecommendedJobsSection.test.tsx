import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { RecommendedJobsSection } from "./RecommendedJobsSection.js";

const mockGetRecommendedJobs = vi.fn();

vi.mock("../../services/recommendationService.js", () => ({
  recommendationService: {
    getRecommendedJobs: (...args: unknown[]) => mockGetRecommendedJobs(...args),
  },
}));

describe("RecommendedJobsSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders empty state when no recommendations exist", async () => {
    mockGetRecommendedJobs.mockResolvedValueOnce({
      success: true,
      message: "ok",
      data: {
        items: [],
        pagination: { total: 0, page: 1, limit: 3, totalPages: 0, hasNext: false, hasPrev: false },
      },
    });

    render(
      <MemoryRouter>
        <RecommendedJobsSection />
      </MemoryRouter>
    );

    expect(await screen.findByText("No job recommendations yet")).toBeInTheDocument();
  });

  it("renders recommended job with match score, skills, explanation, and incomplete-data warning", async () => {
    mockGetRecommendedJobs.mockResolvedValueOnce({
      success: true,
      message: "ok",
      data: {
        items: [
          {
            matchScore: 76.5,
            breakdown: {
              semanticSimilarity: { score: 80, weight: 0.5, weightedScore: 40, available: true, usedFallback: false },
              skillOverlap: { score: 83, weight: 0.35, weightedScore: 29.1, available: true, usedFallback: false },
              experienceFit: { score: 50, weight: 0.15, weightedScore: 7.5, available: false, usedFallback: true },
            },
            matchedSkills: ["TypeScript"],
            missingRequiredSkills: ["Docker"],
            missingPreferredSkills: [],
            explanation: "Matches 1 skill (TypeScript). Missing required: Docker.",
            dataCompleteness: {
              isComplete: false,
              availableComponents: 2,
              totalComponents: 3,
              semanticAvailable: true,
              skillsAvailable: true,
              experienceAvailable: false,
              hasConfirmedCandidateSkills: true,
              missingDataNotes: ["Experience missing"],
            },
            job: {
              id: "job-1",
              title: "Senior Backend Engineer",
              location: "Remote",
              employmentType: "FULL_TIME",
              experienceMin: 3,
              experienceMax: 5,
              salaryMin: null,
              salaryMax: null,
              createdAt: "2026-10-01T00:00:00.000Z",
              company: { id: "c1", name: "Acme Corp", location: "Remote", logoUrl: null },
            },
            hasApplied: false,
            isSaved: false,
          },
        ],
        pagination: { total: 1, page: 1, limit: 3, totalPages: 1, hasNext: false, hasPrev: false },
      },
    });

    render(
      <MemoryRouter>
        <RecommendedJobsSection />
      </MemoryRouter>
    );

    expect(await screen.findByText("Senior Backend Engineer")).toBeInTheDocument();
    expect(screen.getByText("76.5% match")).toBeInTheDocument();
    expect(screen.getByText("TypeScript")).toBeInTheDocument();
    expect(screen.getByText("Docker (req)")).toBeInTheDocument();
    expect(screen.getByText(/Incomplete matching data \(2\/3 signals available\)/i)).toBeInTheDocument();
  });

  it("renders error state when recommendations fail to load", async () => {
    mockGetRecommendedJobs.mockRejectedValueOnce({
      success: false,
      message: "Recommendations temporarily unavailable",
    });

    render(
      <MemoryRouter>
        <RecommendedJobsSection />
      </MemoryRouter>
    );

    expect(await screen.findByText("Unable to load job recommendations")).toBeInTheDocument();
  });

  it("shows 'Insufficient data' instead of a misleading percentage when 0/3 signals are available", async () => {
    mockGetRecommendedJobs.mockResolvedValueOnce({
      success: true,
      message: "ok",
      data: {
        items: [
          {
            matchScore: 7.5,
            breakdown: {
              semanticSimilarity: { score: 0, weight: 0.5, weightedScore: 0, available: false, usedFallback: true },
              skillOverlap: { score: 0, weight: 0.35, weightedScore: 0, available: false, usedFallback: true },
              experienceFit: { score: 50, weight: 0.15, weightedScore: 7.5, available: false, usedFallback: true },
            },
            matchedSkills: [],
            missingRequiredSkills: ["TypeScript"],
            missingPreferredSkills: [],
            explanation: "No confirmed skill overlap with listed job skills yet.",
            dataCompleteness: {
              isComplete: false,
              availableComponents: 0,
              totalComponents: 3,
              semanticAvailable: false,
              skillsAvailable: false,
              experienceAvailable: false,
              hasConfirmedCandidateSkills: false,
              missingDataNotes: ["Candidate has no confirmed profile skills yet."],
            },
            job: {
              id: "job-2",
              title: "Frontend Developer",
              location: "Remote",
              employmentType: "FULL_TIME",
              experienceMin: 1,
              experienceMax: 3,
              salaryMin: null,
              salaryMax: null,
              createdAt: "2026-10-01T00:00:00.000Z",
              company: { id: "c2", name: "Beta Inc", location: "Remote", logoUrl: null },
            },
            hasApplied: false,
            isSaved: false,
          },
        ],
        pagination: { total: 1, page: 1, limit: 3, totalPages: 1, hasNext: false, hasPrev: false },
      },
    });

    render(
      <MemoryRouter>
        <RecommendedJobsSection />
      </MemoryRouter>
    );

    expect(await screen.findByText("Frontend Developer")).toBeInTheDocument();
    expect(screen.getByText("Insufficient data")).toBeInTheDocument();
    expect(screen.queryByText("7.5% match")).not.toBeInTheDocument();
  });
});
