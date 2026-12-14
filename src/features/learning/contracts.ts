import { z } from "zod";
import { parseVideoEmbed } from "../../lib/rich-text";

export const connectedResourceSchema = z.object({
  id: z.string().uuid(),
  label: z.string(),
  kind: z.enum(["link", "pdf", "sheet", "repo"]),
  url: z.string().url().startsWith("https://"),
});

/**
 * Version-1 lesson content blocks. The database stores only that `body` is a JSON array of size
 * 1..100, so additional block types are a code-only change here and in the renderer. Video blocks
 * must resolve to a supported external provider (The Scenes hosts no video).
 */
export const connectedLessonBlockSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("paragraph"), text: z.string().max(4000) }),
  z.object({
    type: z.literal("heading"),
    level: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    text: z.string().max(240),
  }),
  z.object({
    type: z.literal("callout"),
    tone: z.enum(["tip", "warning", "info"]),
    text: z.string().max(2000),
  }),
  z.object({
    type: z.literal("list"),
    ordered: z.boolean(),
    items: z.array(z.string().max(500)).min(1).max(50),
  }),
  z.object({
    type: z.literal("code"),
    language: z.string().max(32).optional(),
    code: z.string().max(8000),
  }),
  z.object({ type: z.literal("quote"), text: z.string().max(2000) }),
  z.object({ type: z.literal("divider") }),
  z
    .object({ type: z.literal("video"), url: z.string().url().max(2048) })
    .refine((value) => parseVideoEmbed(value.url) !== null, {
      message: "Use a YouTube, Vimeo, Loom or Wistia link.",
      path: ["url"],
    }),
]);

export const connectedLessonSchema = z.object({
  id: z.string().uuid(),
  courseId: z.string().uuid(),
  moduleId: z.string().uuid(),
  slug: z.string(),
  title: z.string(),
  summary: z.string(),
  kind: z.enum(["video", "reading", "exercise"]),
  durationMinutes: z.number().int().positive(),
  isPreview: z.boolean(),
  position: z.number().int().positive(),
  body: z.array(connectedLessonBlockSchema),
  resources: z.array(connectedResourceSchema),
  contentAvailable: z.boolean(),
});

export const connectedModuleSchema = z.object({
  id: z.string().uuid(),
  courseId: z.string().uuid(),
  title: z.string(),
  position: z.number().int().positive(),
  lessons: z.array(connectedLessonSchema),
});

export const connectedCourseSchema = z.object({
  id: z.string().uuid(),
  communityId: z.string().uuid(),
  slug: z.string(),
  title: z.string(),
  subtitle: z.string(),
  description: z.string(),
  level: z.enum(["beginner", "intermediate", "advanced"]),
  access: z.enum(["included", "restricted"]),
  instructor: z.object({
    handle: z.string(),
    displayName: z.string(),
    headline: z.string().nullable(),
    location: z.string().nullable(),
    bio: z.string().nullable(),
    avatarUrl: z.string().nullable(),
  }),
  outcomes: z.array(z.string()),
  modules: z.array(connectedModuleSchema),
});

/**
 * What a visitor sees for a community in discovery and on its public landing page. The branding
 * fields are optional so a catalogue built before they existed still parses; every surface renders
 * an honest fallback in that case rather than inventing an image.
 */
export const connectedCommunitySchema = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  name: z.string(),
  tagline: z.string(),
  description: z.string(),
  categorySlug: z.string(),
  privacy: z.enum(["public", "private"]),
  joinPolicy: z.enum(["open", "invite"]),
  accentHue: z.number().int(),
  languages: z.array(z.string()),
  publishedAt: z.string().nullable().optional(),
  coverUrl: z.string().nullable().optional(),
  iconUrl: z.string().nullable().optional(),
  logoUrl: z.string().nullable().optional(),
  aboutBody: z.string().optional(),
  keywords: z.array(z.string()).optional(),
  rules: z.string().optional(),
  memberCount: z.number().int().optional(),
  creator: z
    .object({
      handle: z.string(),
      displayName: z.string(),
      headline: z.string().nullable(),
      location: z.string().nullable(),
      avatarUrl: z.string().nullable(),
    })
    .nullable()
    .optional(),
});

export const connectedCatalogSchema = z.object({
  categories: z.array(
    z.object({
      id: z.string().uuid(),
      name: z.string(),
      slug: z.string(),
      blurb: z.string(),
      accentHue: z.number().int(),
    }),
  ),
  communities: z.array(connectedCommunitySchema),
  courses: z.array(connectedCourseSchema),
});

export type ConnectedCatalog = z.infer<typeof connectedCatalogSchema>;
export type ConnectedCommunity = z.infer<typeof connectedCommunitySchema>;
export type ConnectedCourse = z.infer<typeof connectedCourseSchema>;
export type ConnectedLesson = z.infer<typeof connectedLessonSchema>;

/**
 * The public identity of a single published community, addressable by slug for an unauthenticated
 * visitor even when the community is unlisted or private. It never carries member-only data.
 */
export const publicCommunitySchema = z.object({
  ok: z.boolean(),
  code: z.string().optional(),
  community: z
    .object({
      id: z.string().uuid(),
      slug: z.string(),
      name: z.string(),
      tagline: z.string(),
      description: z.string(),
      privacy: z.enum(["public", "private"]),
      joinPolicy: z.enum(["open", "invite"]),
      discoverability: z.enum(["listed", "unlisted"]).optional(),
      categorySlug: z.string(),
      accentHue: z.number().int(),
      languages: z.array(z.string()),
      publishedAt: z.string().nullable().optional(),
      coverUrl: z.string().nullable().optional(),
      iconUrl: z.string().nullable().optional(),
      logoUrl: z.string().nullable().optional(),
      aboutBody: z.string().optional(),
      keywords: z.array(z.string()).optional(),
      rules: z.string().optional(),
    })
    .nullable()
    .default(null),
});

export type PublicCommunity = z.infer<typeof publicCommunitySchema>;
