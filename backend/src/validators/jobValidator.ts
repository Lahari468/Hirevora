import { z } from "zod";

const skillNameSchema = z
  .string()
  .trim()
  .min(1, "Skill name cannot be empty")
  .max(80, "Skill name must not exceed 80 characters");

function deduplicateSkills(skills: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of skills) {
    const trimmed = raw.trim();
    const key = trimmed.toLowerCase();
    if (!trimmed || seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

const jobBaseSchema = z.object({
  title: z.string().min(5).max(100),
  description: z.string().min(20).max(5000),
  location: z.string().min(2).max(100),
  employmentType: z.enum([
    "FULL_TIME",
    "PART_TIME",
    "INTERNSHIP",
    "CONTRACT",
  ] as const),
  experienceRequired: z.coerce.number().int().min(0).max(50).optional(),
  experienceMin: z.coerce.number().int().min(0).max(50).optional(),
  experienceMax: z.coerce.number().int().min(0).max(50).optional(),
  salaryMin: z.coerce.number().positive().optional(),
  salaryMax: z.coerce.number().positive().optional(),
  requiredSkills: z.array(skillNameSchema).max(50).optional().transform((v) =>
    v ? deduplicateSkills(v) : undefined
  ),
  preferredSkills: z.array(skillNameSchema).max(50).optional().transform((v) =>
    v ? deduplicateSkills(v) : undefined
  ),
});

function validateExperienceRange(
  data: { experienceMin?: number; experienceMax?: number },
  ctx: z.RefinementCtx
) {
  if (
    data.experienceMin !== undefined &&
    data.experienceMax !== undefined &&
    data.experienceMin > data.experienceMax
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["experienceMax"],
      message: "Maximum experience must be greater than or equal to minimum experience",
    });
  }
}

export const createJobSchema = jobBaseSchema.superRefine(validateExperienceRange);

export const updateJobSchema = jobBaseSchema
  .partial()
  .superRefine(validateExperienceRange);

export const publishJobSchema = z.object({
  // No fields required for publishing
});

export const closeJobSchema = z.object({
  // No fields required for closing
});

export const publicJobListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  search: z.string().optional().transform((val) =>
    val ? val.trim() : undefined
  ),
  location: z.string().optional().transform((val) =>
    val ? val.trim() : undefined
  ),
  employmentType: z
    .enum(["FULL_TIME", "PART_TIME", "INTERNSHIP", "CONTRACT"] as const)
    .optional(),
  experienceMin: z.coerce.number().int().min(0).max(50).optional(),
  experienceMax: z.coerce.number().int().min(0).max(50).optional(),
  salaryMin: z.coerce.number().positive().optional(),
  salaryMax: z.coerce.number().positive().optional(),
  companyId: z.string().uuid().optional(),
  sort: z.enum(["newest", "oldest"] as const).default("newest"),
});

export const recruiterJobListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  status: z
    .enum(["DRAFT", "OPEN", "CLOSED"] as const)
    .optional(),
  search: z.string().optional().transform((val) =>
    val ? val.trim() : undefined
  ),
  sort: z.enum(["newest", "oldest", "salary_high", "salary_low"] as const)
    .default("newest"),
});

export type CreateJobRequest = z.infer<typeof createJobSchema>;
export type UpdateJobRequest = z.infer<typeof updateJobSchema>;
export type PublicJobListQuery = z.infer<typeof publicJobListQuerySchema>;
export type RecruiterJobListQuery = z.infer<typeof recruiterJobListQuerySchema>;