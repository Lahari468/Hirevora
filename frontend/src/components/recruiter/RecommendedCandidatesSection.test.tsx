import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { RecommendedCandidatesSection } from "./RecommendedCandidatesSection.js";

const mockGetRecommendedCandidates = vi.fn();

vi.mock("../../services/recommendationService.js", () => ({
  recommendationService: {
    getRecommendedCandidates: (...args: unknown[]) => mockGetRecommendedCandidates(...args),
  },
}));

describe("RecommendedCandidatesSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders empty state when no applicants exist for the job", async () => {
    mockGetRecommendedCandidates.mockResolvedValueOnce({
      success: true,
      message: "ok",
      data: {
        job: { id: "job-1", title: "Backend Engineer", status: "OPEN" },
        items: [],
        pagination: { total: 0, page: 1, limit: 5, totalPages: 0, hasNext: false, hasPrev: false },
      },
    });

    render(
      <MemoryRouter>
        <RecommendedCandidatesSection jobId="job-1" />
      </MemoryRouter>
    );

    expect(await screen.findByText("No applicants to rank yet")).toBeInTheDocument();
  });

  it("renders ranked applicants with match score, skills, and experience", async () => {
    mockGetRecommendedCandidates.mockResolvedValueOnce({
      success: true,
      message: "ok",
      data: {
        job: { id: "job-1", title: "Backend Engineer", status: "OPEN" },
        items: [
          {
            matchScore: 88,
            breakdown: {
              semanticSimilarity: { score: 85, weight: 0.5, weightedScore: 42.5, available: true, usedFallback: false },
              skillOverlap: { score: 100, weight: 0.35, weightedScore: 35, available: true, usedFallback: false },
              experienceFit: { score: 70, weight: 0.15, weightedScore: 10.5, available: true, usedFallback: false },
            },
            matchedSkills: ["TypeScript", "PostgreSQL"],
            missingRequiredSkills: [],
            missingPreferredSkills: ["Redis"],
            explanation: "Matches 2 skills (TypeScript, PostgreSQL).",
            dataCompleteness: {
              isComplete: true,
              availableComponents: 3,
              totalComponents: 3,
              semanticAvailable: true,
              skillsAvailable: true,
              experienceAvailable: true,
              hasConfirmedCandidateSkills: true,
              missingDataNotes: [],
            },
            applicationId: "app-1",
            applicationStatus: "APPLIED",
            appliedAt: "2026-10-03T00:00:00.000Z",
            candidate: {
              id: "cand-1",
              name: "Alice Candidate",
              headline: "Full-Stack Engineer",
              location: "Remote",
              experienceYears: 4,
              education: "B.S. CS",
              confirmedSkills: ["TypeScript", "PostgreSQL"],
            },
          },
        ],
        pagination: { total: 1, page: 1, limit: 5, totalPages: 1, hasNext: false, hasPrev: false },
      },
    });

    render(
      <MemoryRouter>
        <RecommendedCandidatesSection jobId="job-1" />
      </MemoryRouter>
    );

    expect(await screen.findByText("Alice Candidate")).toBeInTheDocument();
    expect(screen.getByText("88% match")).toBeInTheDocument();
    expect(screen.getByText("4 yrs experience")).toBeInTheDocument();
    expect(screen.getByText("TypeScript")).toBeInTheDocument();
  });
});
