import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { JobForm } from "./JobForm.js";

describe("JobForm", () => {
  it("submits requiredSkills, preferredSkills, and experienceMin/experienceMax on create", async () => {
    const onSubmit = vi.fn();
    render(
      <JobForm
        onSubmit={onSubmit}
        isSubmitting={false}
        submitLabel="Create job"
      />
    );

    await userEvent.type(screen.getByLabelText("Job title"), "Full Stack Developer");
    await userEvent.type(
      screen.getByLabelText("Description"),
      "Build full-stack web applications with React, TypeScript, and Node.js."
    );
    await userEvent.type(screen.getByLabelText("Location"), "Remote");
    await userEvent.type(
      screen.getByLabelText("Required skills"),
      "React, TypeScript, Node.js, react"
    );
    await userEvent.type(
      screen.getByLabelText("Preferred skills"),
      "MongoDB, PostgreSQL"
    );
    await userEvent.type(screen.getByLabelText("Minimum experience (years)"), "0");
    await userEvent.type(screen.getByLabelText("Maximum experience (years)"), "2");

    await userEvent.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Full Stack Developer",
        experienceMin: 0,
        experienceMax: 2,
        requiredSkills: ["React", "TypeScript", "Node.js"],
        preferredSkills: ["MongoDB", "PostgreSQL"],
      })
    );
  });

  it("prefills defaultValues when editing and validates experienceMin <= experienceMax", async () => {
    const onSubmit = vi.fn();
    render(
      <JobForm
        defaultValues={{
          title: "Python Developer",
          description: "Build Python data services and FastAPI backends.",
          location: "Bengaluru",
          employmentType: "FULL_TIME",
          experienceMin: 4,
          experienceMax: 2,
          requiredSkillsText: "Python, SQL",
          preferredSkillsText: "FastAPI",
        }}
        onSubmit={onSubmit}
        isSubmitting={false}
        submitLabel="Save changes"
      />
    );

    expect(screen.getByDisplayValue("Python, SQL")).toBeInTheDocument();
    expect(screen.getByDisplayValue("FastAPI")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(
      await screen.findByText(
        "Maximum experience must be greater than or equal to minimum experience"
      )
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
