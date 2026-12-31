import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

const mockShowToast = vi.fn();
const mockGetAnalysis = vi.fn();
const mockAnalyze = vi.fn();
const mockUpdateAnalysis = vi.fn();
const mockConfirmSkills = vi.fn();

vi.mock("../../context/ToastContext.js", () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

vi.mock("../../context/AuthContext.js", () => ({
  useAuth: () => ({ user: { isDemo: false } }),
}));

vi.mock("../../services/resumeService.js", () => ({
  resumeService: {
    getAnalysis: (id: string) => mockGetAnalysis(id),
    analyze: (id: string) => mockAnalyze(id),
    updateAnalysis: (id: string, data: unknown) => mockUpdateAnalysis(id, data),
    confirmSkills: (id: string, skills?: string[]) => mockConfirmSkills(id, skills),
  },
}));

import { ResumeAnalysisSection } from "./ResumeAnalysisSection.js";

const SAMPLE_RESUMES = [
  {
    id: "res-1",
    fileName: "Alice_Resume.pdf",
    fileUrl: "/uploads/resumes/res-1.pdf",
    createdAt: "2026-10-01T00:00:00.000Z",
  },
];

const COMPLETED_ANALYSIS = {
  resumeId: "res-1",
  fileName: "Alice_Resume.pdf",
  status: "COMPLETED",
  parsedData: {
    contact: {
      fullName: "Alice",
      email: "alice@example.com",
      phone: null,
      location: "Remote",
      linkedinUrl: null,
      githubUrl: null,
      portfolioUrl: null,
    },
    summary: "Backend TypeScript engineer",
    education: [
      { institution: "State Univ", degree: "B.S.", fieldOfStudy: "CS", startDate: null, endDate: null },
    ],
    experience: [
      { company: "Acme", role: "SWE", startDate: "2023", endDate: "2025", location: null, highlights: [] },
    ],
    projects: [],
    technicalSkills: ["TypeScript", "PostgreSQL"],
    toolsAndTechnologies: ["Docker"],
    certifications: [],
  },
  errorMessage: null,
  analyzedAt: "2026-10-02T00:00:00.000Z",
  confirmedAt: null,
  savedSkills: [],
};

describe("ResumeAnalysisSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders empty state when candidate has no uploaded resumes", () => {
    render(
      <MemoryRouter>
        <ResumeAnalysisSection resumes={[]} />
      </MemoryRouter>
    );

    expect(screen.getByText("No resume to analyze")).toBeInTheDocument();
  });

  it("supports analyzing, reviewing/editing, and confirming skills", async () => {
    mockGetAnalysis.mockResolvedValueOnce({
      success: true,
      message: "",
      data: {
        resumeId: "res-1",
        fileName: "Alice_Resume.pdf",
        status: "NOT_STARTED",
        parsedData: null,
        errorMessage: null,
        analyzedAt: null,
        confirmedAt: null,
        savedSkills: [],
      },
    });
    mockAnalyze.mockResolvedValueOnce({
      success: true,
      message: "Analyzed",
      data: COMPLETED_ANALYSIS,
    });
    mockUpdateAnalysis.mockResolvedValueOnce({
      success: true,
      message: "Updated",
      data: {
        ...COMPLETED_ANALYSIS,
        parsedData: {
          ...COMPLETED_ANALYSIS.parsedData,
          technicalSkills: ["TypeScript", "PostgreSQL", "React"],
        },
      },
    });
    mockConfirmSkills.mockResolvedValueOnce({
      success: true,
      message: "Confirmed",
      data: {
        ...COMPLETED_ANALYSIS,
        confirmedAt: "2026-10-02T01:00:00.000Z",
        savedSkills: [{ id: "s1", name: "TypeScript", isVerified: false }],
      },
    });

    render(
      <MemoryRouter>
        <ResumeAnalysisSection resumes={SAMPLE_RESUMES} />
      </MemoryRouter>
    );

    await screen.findByText("Ready to analyze");
    await userEvent.click(screen.getByRole("button", { name: /Analyze resume/i }));

    expect(await screen.findByText("Backend TypeScript engineer")).toBeInTheDocument();
    expect(screen.getByText("TypeScript")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Review & edit/i }));
    await userEvent.type(screen.getByPlaceholderText("Add technical skill"), "React");
    await userEvent.click(screen.getByRole("button", { name: "Add technical skill" }));
    await userEvent.click(screen.getByRole("button", { name: /Save edits/i }));

    await waitFor(() => expect(mockUpdateAnalysis).toHaveBeenCalledOnce());

    await userEvent.click(screen.getByRole("button", { name: /Confirm & save skills/i }));

    expect(await screen.findByText("TypeScript (Unverified)")).toBeInTheDocument();
  });

  it("shows temporary unavailable message on 503, prevents duplicate submissions, and allows manual retry", async () => {
    mockGetAnalysis.mockResolvedValueOnce({
      success: true,
      message: "",
      data: {
        resumeId: "res-1",
        fileName: "Alice_Resume.pdf",
        status: "NOT_STARTED",
        parsedData: null,
        errorMessage: null,
        analyzedAt: null,
        confirmedAt: null,
        savedSkills: [],
      },
    });
    mockAnalyze
      .mockRejectedValueOnce({
        success: false,
        message: "AI provider returned server error (503): high demand",
      })
      .mockResolvedValueOnce({
        success: true,
        message: "Analyzed",
        data: COMPLETED_ANALYSIS,
      });

    render(
      <MemoryRouter>
        <ResumeAnalysisSection resumes={SAMPLE_RESUMES} />
      </MemoryRouter>
    );

    await screen.findByText("Ready to analyze");
    await userEvent.click(screen.getByRole("button", { name: /Analyze resume/i }));

    expect(
      await screen.findByText(
        "The AI resume analysis service is temporarily busy. Please try again in a moment."
      )
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Try again/i }));
    expect(await screen.findByText("Backend TypeScript engineer")).toBeInTheDocument();
    expect(mockAnalyze).toHaveBeenCalledTimes(2);
  });
});
