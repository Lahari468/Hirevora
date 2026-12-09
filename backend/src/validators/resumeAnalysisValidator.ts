import { z } from "zod";

const nullableTrimmedString = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null));

const stringList = (maxItems = 50, maxLen = 120) =>
  z
    .array(z.string().trim().min(1).max(maxLen))
    .max(maxItems)
    .default([]);

export const contactInfoSchema = z.object({
  fullName: nullableTrimmedString(150),
  email: nullableTrimmedString(200),
  phone: nullableTrimmedString(50),
  location: nullableTrimmedString(150),
  linkedinUrl: nullableTrimmedString(300),
  githubUrl: nullableTrimmedString(300),
  portfolioUrl: nullableTrimmedString(300),
});

export const educationEntrySchema = z.object({
  institution: z.string().trim().min(1).max(200),
  degree: nullableTrimmedString(150),
  fieldOfStudy: nullableTrimmedString(150),
  startDate: nullableTrimmedString(40),
  endDate: nullableTrimmedString(40),
});

export const experienceEntrySchema = z.object({
  company: z.string().trim().min(1).max(200),
  role: z.string().trim().min(1).max(200),
  startDate: nullableTrimmedString(40),
  endDate: nullableTrimmedString(40),
  location: nullableTrimmedString(150),
  highlights: stringList(15, 400),
});

export const projectEntrySchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: nullableTrimmedString(600),
  technologies: stringList(20, 80),
  url: nullableTrimmedString(300),
});

export const parsedResumeSchema = z.object({
  contact: contactInfoSchema.default({
    fullName: null,
    email: null,
    phone: null,
    location: null,
    linkedinUrl: null,
    githubUrl: null,
    portfolioUrl: null,
  }),
  summary: nullableTrimmedString(2000),
  education: z.array(educationEntrySchema).max(20).default([]),
  experience: z.array(experienceEntrySchema).max(30).default([]),
  projects: z.array(projectEntrySchema).max(30).default([]),
  technicalSkills: stringList(60, 80),
  toolsAndTechnologies: stringList(60, 80),
  certifications: stringList(30, 200),
});

export const updateResumeAnalysisSchema = parsedResumeSchema;

export const confirmResumeSkillsSchema = z.object({
  skills: z.array(z.string().trim().min(1).max(80)).max(80).optional(),
});

export type ParsedResumeData = z.infer<typeof parsedResumeSchema>;
export type UpdateResumeAnalysisRequest = z.infer<typeof updateResumeAnalysisSchema>;
export type ConfirmResumeSkillsRequest = z.infer<typeof confirmResumeSkillsSchema>;
