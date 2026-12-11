import { z } from "zod";
import { isAllowlistedPlatformDoc } from "../services/ragIngestionService.js";

export const assistantChatSchema = z
  .object({
    conversationId: z.string().uuid("Invalid conversation ID format").optional(),
    message: z
      .string()
      .trim()
      .min(1, "Message is required")
      .max(2000, "Message must not exceed 2000 characters"),
    contextType: z.enum(["JOB", "APPLICATION", "GENERAL"] as const).optional(),
    contextId: z.string().uuid("Invalid context ID format").optional(),
  })
  .superRefine((data, ctx) => {
    if (
      (data.contextType === "JOB" || data.contextType === "APPLICATION") &&
      !data.contextId
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["contextId"],
        message: "contextId is required when contextType is JOB or APPLICATION",
      });
    }
    if (data.contextId && (!data.contextType || data.contextType === "GENERAL")) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["contextType"],
        message: "contextType must be JOB or APPLICATION when contextId is provided",
      });
    }
  });

export const conversationIdParamSchema = z.object({
  id: z.string().uuid("Invalid conversation ID format"),
});

export const conversationListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const reindexDocsSchema = z.object({
  docKeys: z
    .array(z.string().trim().min(1).max(80))
    .max(20)
    .optional()
    .superRefine((keys, ctx) => {
      if (!keys) return;
      for (const k of keys) {
        if (!isAllowlistedPlatformDoc(k)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Document key '${k}' is not in the approved platform documentation allowlist`,
          });
        }
      }
    }),
});
