import { beforeEach, describe, expect, it, vi } from "vitest";

const { candidateFindUnique, jobFindUnique, resumeFindUnique, applicationFindUnique } = vi.hoisted(() => ({
  candidateFindUnique: vi.fn(),
  jobFindUnique: vi.fn(),
  resumeFindUnique: vi.fn(),
  applicationFindUnique: vi.fn(),
}));

vi.mock("../utils/prismaClient.js", () => ({
  prisma: {
    candidateProfile: { findUnique: candidateFindUnique },
    job: { findUnique: jobFindUnique },
    resume: { findUnique: resumeFindUnique },
    application: { findUnique: applicationFindUnique },
  },
}));

import * as applicationService from "./applicationService.js";

describe("demo application privacy", () => {
  beforeEach(() => vi.clearAllMocks());

  it("prevents real candidates from applying to demo jobs", async () => {
    candidateFindUnique.mockResolvedValueOnce({
      id: "candidate-profile-real",
      user: { demoNamespace: null },
    });
    jobFindUnique.mockResolvedValueOnce({
      id: "demo-job",
      demoNamespace: "hirevora-public-demo-v1",
      status: "OPEN",
      company: { id: "demo-company", name: "Demo · Northstar" },
    });

    await expect(applicationService.createApplication("real-user", {
      jobId: "demo-job",
      resumeId: "resume-id",
      coverLetter: "Interested in the role",
    })).rejects.toMatchObject({ statusCode: 404 });
    expect(resumeFindUnique).not.toHaveBeenCalled();
  });

  it("keeps candidate application details private to the owning profile", async () => {
    candidateFindUnique.mockResolvedValueOnce({ id: "candidate-profile-owner" });
    applicationFindUnique.mockResolvedValueOnce({
      id: "another-candidates-app",
      candidateId: "candidate-profile-other",
    });

    await expect(applicationService.getCandidateApplication("another-candidates-app", "owner-user"))
      .rejects.toMatchObject({ statusCode: 404 });
  });
});
