import { z } from "zod";

/**
 * Persisted onboarding contracts. The browser store still owns fixture-mode progress; these schemas
 * validate the connected payload before it reaches the database command.
 */

export const onboardingRoleSchema = z.enum(["learner", "creator"]);

export const saveOnboardingSchema = z.object({
  role: onboardingRoleSchema,
  focusAreas: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  avatarHue: z.number().int().min(0).max(359).default(246),
  firstCourseId: z.string().uuid().nullable().default(null),
  currentStep: z.number().int().min(1).max(10).default(1),
  completed: z.boolean().default(false),
});

export type PersistedOnboarding = Readonly<{
  role: "learner" | "creator";
  focusAreas: string[];
  avatarHue: number;
  firstCourseId: string | null;
  currentStep: number;
  completedAt: string | null;
}>;

export type SaveOnboardingInput = z.infer<typeof saveOnboardingSchema>;

export const persistedOnboardingSchema = z.object({
  role: onboardingRoleSchema,
  focusAreas: z.array(z.string()),
  avatarHue: z.number().int(),
  firstCourseId: z.string().uuid().nullable(),
  currentStep: z.number().int(),
  completedAt: z.string().nullable(),
});

export const onboardingResponseSchema = z.object({
  ok: z.boolean(),
  code: z.string().optional(),
  onboarding: persistedOnboardingSchema.nullable().optional(),
});
