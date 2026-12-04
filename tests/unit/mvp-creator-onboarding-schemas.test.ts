import { describe, expect, test } from "bun:test";
import {
  addResourceSchema,
  createCommunitySchema,
  createCourseSchema,
  createLessonSchema,
  outcomesSchema,
  updateCommunitySchema,
  updateLessonSchema,
} from "../../src/features/creator/contracts";
import {
  persistedOnboardingSchema,
  saveOnboardingSchema,
} from "../../src/features/onboarding/schemas";

const UUID = "123e4567-e89b-12d3-a456-426614174000";

describe("MVP — creator community contract", () => {
  const base = {
    name: "AI Builders",
    tagline: "Ship useful AI together.",
    description: "A practical room for people building with language models.",
    privacy: "public" as const,
    joinPolicy: "open" as const,
  };

  test("accepts a public, open community and applies defaults", () => {
    const parsed = createCommunitySchema.parse(base);
    expect(parsed.accentHue).toBe(246);
    expect(parsed.languages).toEqual(["en"]);
  });

  test("rejects a private community that is not invite-only", () => {
    const result = createCommunitySchema.safeParse({
      ...base,
      privacy: "private",
      joinPolicy: "open",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === "joinPolicy")).toBe(true);
    }
  });

  test("accepts a private invite-only community", () => {
    const result = createCommunitySchema.safeParse({
      ...base,
      privacy: "private",
      joinPolicy: "invite",
    });
    expect(result.success).toBe(true);
  });

  test("rejects duplicate languages", () => {
    const result = createCommunitySchema.safeParse({ ...base, languages: ["en", "en"] });
    expect(result.success).toBe(false);
  });

  test("rejects a malformed language tag", () => {
    const result = createCommunitySchema.safeParse({ ...base, languages: ["English"] });
    expect(result.success).toBe(false);
  });

  test("update requires a community id", () => {
    const result = updateCommunitySchema.safeParse({ ...base });
    expect(result.success).toBe(false);
    expect(updateCommunitySchema.safeParse({ ...base, communityId: UUID }).success).toBe(true);
  });
});

describe("MVP — creator course and lesson contracts", () => {
  test("create course rejects an empty subtitle", () => {
    const result = createCourseSchema.safeParse({
      communityId: UUID,
      title: "Evals for small teams",
      subtitle: "",
      description: "A short course.",
      level: "beginner",
    });
    expect(result.success).toBe(false);
  });

  test("create lesson applies isPreview and body defaults", () => {
    const parsed = createLessonSchema.parse({
      moduleId: UUID,
      title: "Why evals matter",
      summary: "A ten minute opener.",
      kind: "reading",
      durationMinutes: 10,
    });
    expect(parsed.isPreview).toBe(false);
    expect(parsed.body).toEqual([]);
  });

  test("create lesson rejects an out-of-range duration", () => {
    const result = createLessonSchema.safeParse({
      moduleId: UUID,
      title: "Too long",
      summary: "summary",
      kind: "reading",
      durationMinutes: 0,
    });
    expect(result.success).toBe(false);
  });

  test("update lesson requires a lesson id", () => {
    const base = {
      title: "Naming things",
      summary: "summary",
      kind: "reading" as const,
      durationMinutes: 5,
    };
    expect(updateLessonSchema.safeParse(base).success).toBe(false);
    expect(updateLessonSchema.safeParse({ ...base, lessonId: UUID }).success).toBe(true);
  });

  test("outcomes reject more than twelve entries", () => {
    const outcomes = Array.from({ length: 13 }, (_, index) => `Outcome ${index}`);
    expect(outcomesSchema.safeParse({ courseId: UUID, outcomes }).success).toBe(false);
  });

  test("resources require a full https address", () => {
    const valid = addResourceSchema.safeParse({
      lessonId: UUID,
      label: "Worksheet",
      kind: "pdf",
      url: "https://example.com/worksheet.pdf",
    });
    expect(valid.success).toBe(true);
    const insecure = addResourceSchema.safeParse({
      lessonId: UUID,
      label: "Worksheet",
      kind: "pdf",
      url: "http://example.com/worksheet.pdf",
    });
    expect(insecure.success).toBe(false);
  });
});

describe("MVP — persisted onboarding contract", () => {
  test("save applies defaults for an empty submission", () => {
    const parsed = saveOnboardingSchema.parse({ role: "learner" });
    expect(parsed.focusAreas).toEqual([]);
    expect(parsed.avatarHue).toBe(246);
    expect(parsed.firstCourseId).toBeNull();
    expect(parsed.currentStep).toBe(1);
    expect(parsed.completed).toBe(false);
  });

  test("rejects an unknown role", () => {
    expect(saveOnboardingSchema.safeParse({ role: "admin" }).success).toBe(false);
  });

  test("rejects an out-of-range avatar hue", () => {
    expect(saveOnboardingSchema.safeParse({ role: "creator", avatarHue: 400 }).success).toBe(false);
  });

  test("rejects a non-UUID first course id", () => {
    expect(
      saveOnboardingSchema.safeParse({ role: "learner", firstCourseId: "course-1" }).success,
    ).toBe(false);
  });

  test("persisted shape accepts a completed record", () => {
    const parsed = persistedOnboardingSchema.parse({
      role: "creator",
      focusAreas: ["ai"],
      avatarHue: 200,
      firstCourseId: UUID,
      currentStep: 3,
      completedAt: new Date().toISOString(),
    });
    expect(parsed.completedAt).toBeTruthy();
  });
});
