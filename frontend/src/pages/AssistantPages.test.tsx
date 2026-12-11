import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { CandidateAssistantPage } from "./candidate/AssistantPage.js";
import { RecruiterAssistantPage } from "./recruiter/AssistantPage.js";
import { AdminAssistantPage } from "./admin/AssistantPage.js";
import { JobDetails as CandidateJobDetails } from "./candidate/JobDetails.js";
import { JobDetails as RecruiterJobDetails } from "./recruiter/JobDetails.js";

const mockListConversations = vi.fn();

vi.mock("../services/assistantService.js", () => ({
  assistantService: {
    sendMessage: vi.fn(),
    listConversations: (...args: unknown[]) => mockListConversations(...args),
    getConversation: vi.fn(),
    deleteConversation: vi.fn(),
  },
}));

vi.mock("../context/AuthContext.js", () => ({
  useAuth: () => ({
    user: { id: "u-1", name: "Test User", email: "test@hirevora.test", role: "CANDIDATE", isActive: true },
    logout: vi.fn(),
  }),
}));

vi.mock("../context/ToastContext.js", () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

vi.mock("../hooks/useNotifications.js", () => ({
  useNotifications: () => ({ notifications: [], unreadCount: 0, refetch: vi.fn() }),
}));

vi.mock("../hooks/useJobDetails.js", () => ({
  useJobDetails: () => ({
    data: {
      id: "11111111-1111-4111-8111-111111111111",
      title: "Full Stack Engineer",
      description: "Build React and Node apps",
      location: "Remote",
      employmentType: "FULL_TIME",
      experienceMin: 1,
      experienceMax: 3,
      salaryMin: null,
      salaryMax: null,
      status: "OPEN",
      createdAt: "2026-12-01T00:00:00.000Z",
      company: { id: "c-1", name: "Hirevora Labs" },
    },
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock("../hooks/useSavedJobs.js", () => ({
  useSavedJobs: () => ({ savedJobs: [], refetch: vi.fn() }),
}));

vi.mock("../hooks/useApplications.js", () => ({
  useApplications: () => ({ applications: [] }),
}));

vi.mock("../hooks/useRecruiterJobDetails.js", () => ({
  useRecruiterJobDetails: () => ({
    data: {
      id: "22222222-2222-4222-8222-222222222222",
      title: "Backend Engineer",
      description: "Build APIs",
      location: "Remote",
      employmentType: "FULL_TIME",
      experienceMin: 2,
      experienceMax: 4,
      salaryMin: null,
      salaryMax: null,
      status: "OPEN",
      createdAt: "2026-12-01T00:00:00.000Z",
      company: { id: "c-1", name: "Hirevora Labs" },
      requiredSkills: ["Node.js"],
      preferredSkills: [],
    },
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock("../hooks/useJobApplications.js", () => ({
  useJobApplications: () => ({
    applications: [],
    pagination: { total: 0, page: 1, limit: 10, totalPages: 0, hasNext: false, hasPrev: false },
    updateFilters: vi.fn(),
    isLoading: false,
  }),
}));

vi.mock("../components/recruiter/RecommendedCandidatesSection.js", () => ({
  RecommendedCandidatesSection: () => <div data-testid="recommended-candidates" />,
}));

describe("Role Assistant Pages & Contextual Job Entry Points", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListConversations.mockResolvedValue({
      success: true,
      message: "ok",
      data: {
        items: [],
        pagination: { total: 0, page: 1, limit: 30, totalPages: 0, hasNext: false, hasPrev: false },
      },
    });
  });

  it("renders CandidateAssistantPage with candidate suggestions and URL job context", async () => {
    render(
      <MemoryRouter
        initialEntries={[
          "/candidate/assistant?contextType=JOB&contextId=11111111-1111-4111-8111-111111111111&contextLabel=Full%20Stack%20Engineer",
        ]}
      >
        <Routes>
          <Route path="/candidate/assistant" element={<CandidateAssistantPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("Explain the requirements of a job.")).toBeInTheDocument();
    expect(screen.getByText("What skills am I missing?")).toBeInTheDocument();
    expect(screen.getByText("Help me prepare for an interview.")).toBeInTheDocument();
    expect(screen.getByText("Explain my job match score.")).toBeInTheDocument();
    expect(screen.getByText("Job Context: Full Stack Engineer")).toBeInTheDocument();
  });

  it("renders RecruiterAssistantPage with recruiter suggestions", async () => {
    render(
      <MemoryRouter initialEntries={["/recruiter/assistant"]}>
        <Routes>
          <Route path="/recruiter/assistant" element={<RecruiterAssistantPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("Summarize applicants for my job.")).toBeInTheDocument();
    expect(screen.getByText("Explain why a candidate matches.")).toBeInTheDocument();
    expect(screen.getByText("What skills are common among applicants?")).toBeInTheDocument();
    expect(screen.getByText("Explain the requirements of my job.")).toBeInTheDocument();
  });

  it("renders AdminAssistantPage with admin suggestions", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/assistant"]}>
        <Routes>
          <Route path="/admin/assistant" element={<AdminAssistantPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("Explain platform policies.")).toBeInTheDocument();
    expect(screen.getByText("Explain role permissions.")).toBeInTheDocument();
    expect(screen.getByText("How does the recruitment workflow work?")).toBeInTheDocument();
  });

  it("renders contextual assistant entry point on Candidate Job Details", () => {
    render(
      <MemoryRouter initialEntries={["/candidate/jobs/11111111-1111-4111-8111-111111111111"]}>
        <Routes>
          <Route path="/candidate/jobs/:jobId" element={<CandidateJobDetails />} />
        </Routes>
      </MemoryRouter>
    );

    const link = screen.getByRole("link", { name: "Ask Assistant about this job" });
    expect(link).toHaveAttribute(
      "href",
      "/candidate/assistant?contextType=JOB&contextId=11111111-1111-4111-8111-111111111111&contextLabel=Full%20Stack%20Engineer"
    );
  });

  it("renders contextual assistant entry point on Recruiter Job Details", () => {
    render(
      <MemoryRouter initialEntries={["/recruiter/jobs/22222222-2222-4222-8222-222222222222"]}>
        <Routes>
          <Route path="/recruiter/jobs/:jobId" element={<RecruiterJobDetails />} />
        </Routes>
      </MemoryRouter>
    );

    const link = screen.getByRole("link", { name: "Ask Assistant about applicants" });
    expect(link).toHaveAttribute(
      "href",
      "/recruiter/assistant?contextType=JOB&contextId=22222222-2222-4222-8222-222222222222&contextLabel=Backend%20Engineer"
    );
  });
});
