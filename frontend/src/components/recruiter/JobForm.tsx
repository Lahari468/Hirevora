import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Input } from "../ui/Input.js";
import { Select } from "../ui/Select.js";
import { Textarea } from "../ui/Textarea.js";
import { Button } from "../ui/Button.js";
import { Badge } from "../ui/Badge.js";
import type { CreateJobPayload, EmploymentType } from "../../types/index.js";

const EMPLOYMENT_TYPE_OPTIONS = [
  { value: "FULL_TIME", label: "Full-time" },
  { value: "PART_TIME", label: "Part-time" },
  { value: "INTERNSHIP", label: "Internship" },
  { value: "CONTRACT", label: "Contract" },
];

export function parseSkillList(raw: string | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    const key = trimmed.toLowerCase();
    if (!trimmed || seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

const optionalExpNumber = z.preprocess(
  (val) => (val === "" || val === null || val === undefined || Number.isNaN(val) ? undefined : val),
  z.coerce.number().int().min(0).max(50).optional()
);

const optionalPositiveNumber = z.preprocess(
  (val) => (val === "" || val === null || val === undefined || Number.isNaN(val) ? undefined : val),
  z.coerce.number().positive().optional()
);

/** Mirrors the backend's createJobSchema/updateJobSchema (backend/src/validators/jobValidator.ts). */
const jobFormSchema = z
  .object({
    title: z.string().min(5, "At least 5 characters").max(100),
    description: z.string().min(20, "At least 20 characters").max(5000),
    location: z.string().min(2, "At least 2 characters").max(100),
    employmentType: z.enum(["FULL_TIME", "PART_TIME", "INTERNSHIP", "CONTRACT"]),
    experienceMin: optionalExpNumber,
    experienceMax: optionalExpNumber,
    salaryMin: optionalPositiveNumber,
    salaryMax: optionalPositiveNumber,
    requiredSkillsText: z.string().optional(),
    preferredSkillsText: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    const min = Number.isNaN(data.experienceMin) ? undefined : data.experienceMin;
    const max = Number.isNaN(data.experienceMax) ? undefined : data.experienceMax;
    if (min !== undefined && max !== undefined && min > max) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["experienceMax"],
        message: "Maximum experience must be greater than or equal to minimum experience",
      });
    }
  });

export type JobFormValues = z.infer<typeof jobFormSchema>;

export interface JobFormProps {
  defaultValues?: Partial<JobFormValues>;
  onSubmit: (values: CreateJobPayload) => Promise<void> | void;
  isSubmitting: boolean;
  submitLabel: string;
  serverError?: string | null;
}

export function JobForm({
  defaultValues,
  onSubmit,
  isSubmitting,
  submitLabel,
  serverError,
}: JobFormProps): JSX.Element {
  const {
    register,
    watch,
    handleSubmit,
    formState: { errors },
  } = useForm<JobFormValues>({
    resolver: zodResolver(jobFormSchema),
    defaultValues,
  });

  const requiredPreview = parseSkillList(watch("requiredSkillsText"));
  const preferredPreview = parseSkillList(watch("preferredSkillsText"));

  const submit = handleSubmit((values) => {
    const expMin = Number.isNaN(values.experienceMin) ? undefined : values.experienceMin;
    const expMax = Number.isNaN(values.experienceMax) ? undefined : values.experienceMax;
    const payload: CreateJobPayload = {
      title: values.title,
      description: values.description,
      location: values.location,
      employmentType: values.employmentType as EmploymentType,
      experienceMin: expMin,
      experienceMax: expMax,
      salaryMin: Number.isNaN(values.salaryMin) ? undefined : values.salaryMin,
      salaryMax: Number.isNaN(values.salaryMax) ? undefined : values.salaryMax,
      requiredSkills: parseSkillList(values.requiredSkillsText),
      preferredSkills: parseSkillList(values.preferredSkillsText),
    };
    return onSubmit(payload);
  });

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      {serverError && (
        <p role="alert" className="rounded-md bg-danger-50 px-3 py-2 text-sm text-danger-700">
          {serverError}
        </p>
      )}

      <Input
        label="Job title"
        placeholder="e.g. Senior Frontend Engineer"
        error={errors.title?.message}
        {...register("title")}
      />

      <Textarea
        label="Description"
        placeholder="Describe the role, responsibilities, and what a great candidate looks like"
        rows={8}
        error={errors.description?.message}
        {...register("description")}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="Location"
          placeholder="e.g. Remote, Bangalore"
          error={errors.location?.message}
          {...register("location")}
        />
        <Select
          label="Employment type"
          options={EMPLOYMENT_TYPE_OPTIONS}
          error={errors.employmentType?.message}
          {...register("employmentType")}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <Input
            label="Required skills"
            placeholder="e.g. React, TypeScript, Node.js"
            hint="Comma-separated"
            error={errors.requiredSkillsText?.message}
            {...register("requiredSkillsText")}
          />
          {requiredPreview.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {requiredPreview.map((s) => (
                <Badge key={s} variant="info">
                  {s}
                </Badge>
              ))}
            </div>
          )}
        </div>
        <div>
          <Input
            label="Preferred skills"
            placeholder="e.g. PostgreSQL, MongoDB"
            hint="Optional, comma-separated"
            error={errors.preferredSkillsText?.message}
            {...register("preferredSkillsText")}
          />
          {preferredPreview.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {preferredPreview.map((s) => (
                <Badge key={s} variant="neutral">
                  {s}
                </Badge>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          label="Minimum experience (years)"
          type="number"
          min={0}
          max={50}
          hint="Optional"
          error={errors.experienceMin?.message}
          {...register("experienceMin")}
        />
        <Input
          label="Maximum experience (years)"
          type="number"
          min={0}
          max={50}
          hint="Optional"
          error={errors.experienceMax?.message}
          {...register("experienceMax")}
        />
        <Input
          label="Minimum salary"
          type="number"
          min={0}
          hint="Optional"
          error={errors.salaryMin?.message}
          {...register("salaryMin")}
        />
        <Input
          label="Maximum salary"
          type="number"
          min={0}
          hint="Optional"
          error={errors.salaryMax?.message}
          {...register("salaryMax")}
        />
      </div>

      <div className="flex justify-end">
        <Button type="submit" isLoading={isSubmitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
