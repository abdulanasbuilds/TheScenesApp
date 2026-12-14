import { z } from "zod";
import { connectedLessonBlockSchema } from "../learning/contracts";

/**
 * Creator publishing contracts.
 *
 * These schemas are shared by the server functions and the studio UI. They mirror the database
 * constraints so an invalid draft is rejected with a field message before any write happens.
 */

export const accentHueSchema = z.number().int().min(0).max(359);
export const languageTagSchema = z
  .string()
  .trim()
  .regex(/^[a-z]{2,3}(?:-[a-z]{2})?$/, "Use a language tag like en or pt-br.");

export const creatorWorkspaceSchema = z.object({
  name: z.string().trim().min(2, "Use at least 2 characters.").max(100),
});

const communitySettingsShape = {
  tagline: z.string().trim().min(1, "Add a one-line tagline.").max(160),
  description: z.string().trim().min(1, "Describe who this community is for.").max(4000),
  privacy: z.enum(["public", "private"]),
  joinPolicy: z.enum(["open", "invite"]),
  accentHue: accentHueSchema.default(246),
  languages: z.array(languageTagSchema).min(1).max(8).default(["en"]),
  categoryId: z.string().uuid().nullable().optional(),
};

/**
 * Mirrors the database constraints so an invalid combination is a field error rather than a failed
 * command: a private community must be invite-only, and duplicate language tags are rejected.
 */
function refineCommunitySettings(
  value: { privacy: "public" | "private"; joinPolicy: "open" | "invite"; languages: string[] },
  ctx: z.RefinementCtx,
): void {
  if (value.privacy === "private" && value.joinPolicy !== "invite") {
    ctx.addIssue({
      code: "custom",
      path: ["joinPolicy"],
      message: "A private community must be invite-only.",
    });
  }
  if (new Set(value.languages).size !== value.languages.length) {
    ctx.addIssue({
      code: "custom",
      path: ["languages"],
      message: "Remove duplicate languages.",
    });
  }
}

export const createCommunitySchema = z
  .object({
    name: z.string().trim().min(2, "Use at least 2 characters.").max(100),
    ...communitySettingsShape,
  })
  .superRefine(refineCommunitySettings);

export const updateCommunitySchema = z
  .object({
    communityId: z.string().uuid(),
    ...communitySettingsShape,
  })
  .superRefine(refineCommunitySettings);

export const publicationSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["draft", "published", "archived"]),
});

export const createCourseSchema = z.object({
  communityId: z.string().uuid(),
  title: z.string().trim().min(2, "Use at least 2 characters.").max(140),
  subtitle: z.string().trim().min(1, "Add a short subtitle.").max(220),
  description: z.string().trim().min(1, "Describe what the course covers.").max(5000),
  level: z.enum(["beginner", "intermediate", "advanced"]),
});

export const updateCourseSchema = createCourseSchema.omit({ communityId: true }).extend({
  courseId: z.string().uuid(),
});

export const createModuleSchema = z.object({
  courseId: z.string().uuid(),
  title: z.string().trim().min(2, "Use at least 2 characters.").max(140),
});

export const updateModuleSchema = z.object({
  moduleId: z.string().uuid(),
  title: z.string().trim().min(2).max(140),
});

export const deleteItemSchema = z.object({ id: z.string().uuid() });

export const lessonBodySchema = z.array(connectedLessonBlockSchema).max(100);

export const createLessonSchema = z.object({
  moduleId: z.string().uuid(),
  title: z.string().trim().min(2, "Use at least 2 characters.").max(180),
  summary: z.string().trim().min(1, "Add a one-line summary.").max(500),
  kind: z.enum(["video", "reading", "exercise"]),
  durationMinutes: z.number().int().min(1).max(600),
  isPreview: z.boolean().default(false),
  body: lessonBodySchema.default([]),
});

export const updateLessonSchema = createLessonSchema.omit({ moduleId: true }).extend({
  lessonId: z.string().uuid(),
});

export const outcomesSchema = z.object({
  courseId: z.string().uuid(),
  outcomes: z.array(z.string().trim().min(1).max(240)).max(12),
});

export const addResourceSchema = z.object({
  lessonId: z.string().uuid(),
  label: z.string().trim().min(1).max(120),
  kind: z.enum(["link", "pdf", "sheet", "repo"]),
  url: z
    .string()
    .trim()
    .url("Use a full https:// address.")
    .startsWith("https://", "Use a secure https:// address.")
    .max(2048),
});

export type CreateCommunityInput = z.infer<typeof createCommunitySchema>;
export type UpdateCommunityInput = z.infer<typeof updateCommunitySchema>;
export type CreateCourseInput = z.infer<typeof createCourseSchema>;
export type UpdateCourseInput = z.infer<typeof updateCourseSchema>;
export type CreateModuleInput = z.infer<typeof createModuleSchema>;
export type CreateLessonInput = z.infer<typeof createLessonSchema>;
export type UpdateLessonInput = z.infer<typeof updateLessonSchema>;
export type AddResourceInput = z.infer<typeof addResourceSchema>;

export type CreatorWorkspace = Readonly<{
  id: string;
  name: string;
  slug: string;
}>;

export type CreatorCategory = Readonly<{
  id: string;
  slug: string;
  name: string;
}>;

export type CreatorLesson = Readonly<{
  id: string;
  title: string;
  summary: string;
  kind: "video" | "reading" | "exercise";
  durationMinutes: number;
  isPreview: boolean;
  position: number;
  body: z.infer<typeof connectedLessonBlockSchema>[];
  resources: ReadonlyArray<{ id: string; label: string; kind: string; url: string }>;
  /** Days after a learner starts that this lesson unlocks; 0 means immediately. */
  unlockAfterDays?: number;
}>;

export type CreatorModule = Readonly<{
  id: string;
  title: string;
  position: number;
  lessons: CreatorLesson[];
}>;

export type CreatorCourse = Readonly<{
  id: string;
  slug: string;
  communityId: string;
  title: string;
  subtitle: string;
  description: string;
  level: "beginner" | "intermediate" | "advanced";
  status: "draft" | "published" | "archived";
  outcomes: string[];
  modules: CreatorModule[];
  coverUrl?: string | null;
  /** Minimum member level allowed to open the course; 0 means every member. */
  accessLevel?: number;
}>;

export type CreatorCommunity = Readonly<{
  id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  privacy: "public" | "private";
  joinPolicy: "open" | "invite";
  status: "draft" | "published" | "archived";
  accentHue: number;
  languages: string[];
  categoryId: string | null;
  /** Branding assets stored on this deployment's media origin, or null when the default is used. */
  coverUrl?: string | null;
  iconUrl?: string | null;
  logoUrl?: string | null;
  /** Long-form About page body for the public community page. */
  aboutBody?: string;
  groupColor?: string;
  keywords?: string[];
  welcomeMessage?: string;
  welcomeEnabled?: boolean;
  /** Community rules/guidelines, rendered on the public community page before joining. */
  rules?: string;
}>;

export type CreatorWorkspaceSnapshot = {
  workspace: CreatorWorkspace | null;
  categories: CreatorCategory[];
  community: CreatorCommunity | null;
  courses: CreatorCourse[];
};

/* ------------------------------------------------------------------ community posts */

const postBodySchema = z.string().trim().min(1, "Write something to post.").max(8_000);
const postTitleSchema = z
  .string()
  .trim()
  .max(180, "Titles are limited to 180 characters.")
  .optional()
  .nullable();
const commentBodySchema = z.string().trim().min(1, "Write a comment.").max(2_000);

/**
 * A post image URL. It must be an absolute URL; the service additionally rejects anything that does
 * not live under this deployment's own media origin, so an arbitrary external image can never be
 * persisted on a post.
 */
const postImageUrlSchema = z
  .string()
  .trim()
  .url("Use the uploaded image address.")
  .max(500)
  .nullable()
  .optional();

export const createPostSchema = z.object({
  communityId: z.string().uuid(),
  title: postTitleSchema,
  body: postBodySchema,
  imageUrl: postImageUrlSchema,
});

export const updatePostSchema = z.object({
  communityId: z.string().uuid(),
  postId: z.string().uuid(),
  title: postTitleSchema,
  body: postBodySchema,
  imageUrl: postImageUrlSchema,
});

/**
 * Image upload for a community post. Same bounded base64 contract as profile uploads; the server
 * writes the bytes to object storage and returns the public URL that the composer then submits with
 * the post.
 */
export const uploadPostImageSchema = z
  .object({
    communityId: z.string().uuid(),
    contentType: z.enum(["image/png", "image/jpeg", "image/webp"], {
      message: "Use a PNG, JPEG or WebP image.",
    }),
    dataBase64: z.string().min(1, "Choose an image.").max(8_000_000, "Keep images under 5 MB."),
  })
  .strict();

/** Branding image upload for a community (cover, icon or logo). */
export const uploadCommunityBrandingSchema = z
  .object({
    communityId: z.string().uuid(),
    contentType: z.enum(["image/png", "image/jpeg", "image/webp"], {
      message: "Use a PNG, JPEG or WebP image.",
    }),
    dataBase64: z.string().min(1, "Choose an image.").max(8_000_000, "Keep images under 5 MB."),
  })
  .strict();

export const deletePostSchema = z.object({
  communityId: z.string().uuid(),
  postId: z.string().uuid(),
});

export const createPostCommentSchema = z.object({
  communityId: z.string().uuid(),
  postId: z.string().uuid(),
  body: commentBodySchema,
});

export const updatePostCommentSchema = z.object({
  communityId: z.string().uuid(),
  commentId: z.string().uuid(),
  body: commentBodySchema,
});

export const deletePostCommentSchema = z.object({
  communityId: z.string().uuid(),
  commentId: z.string().uuid(),
});

export type CreatePostInput = z.infer<typeof createPostSchema>;
export type UpdatePostInput = z.infer<typeof updatePostSchema>;
export type DeletePostInput = z.infer<typeof deletePostSchema>;
export type CreatePostCommentInput = z.infer<typeof createPostCommentSchema>;
export type UpdatePostCommentInput = z.infer<typeof updatePostCommentSchema>;
export type DeletePostCommentInput = z.infer<typeof deletePostCommentSchema>;
export type UploadPostImageInput = z.infer<typeof uploadPostImageSchema>;
export type UploadCommunityBrandingInput = z.infer<typeof uploadCommunityBrandingSchema>;

export type CreatorPostComment = Readonly<{
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  /** True when the signed-in caller wrote this comment and may edit it. */
  canEdit: boolean;
}>;

export type CreatorPost = Readonly<{
  id: string;
  communityId: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  /** Absolute public URL of the author's avatar, or null when they use initials. */
  authorAvatarUrl: string | null;
  title: string | null;
  body: string;
  /** Absolute public URL of an attached image stored on this deployment's media origin, or null. */
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
  /** True when the signed-in caller wrote this post and may edit it. */
  canEdit: boolean;
  comments: CreatorPostComment[];
}>;

export type CreatorPosts = Readonly<{ posts: CreatorPost[] }>;

/**
 * A community member as shown in the creator directory. This is a display projection only: no email
 * or account identifiers beyond the public profile are exposed, and the list comes from a
 * manager-scoped read that derives the caller inside the database.
 */
export const creatorCommunityMemberSchema = z.object({
  id: z.string().uuid(),
  displayName: z.string(),
  handle: z.string(),
  headline: z.string().nullable(),
  role: z.enum(["member", "moderator", "manager"]),
  status: z.enum(["active", "invited", "paused", "banned", "left"]),
  joinedAt: z.string().nullable(),
});

export type CreatorCommunityMember = z.infer<typeof creatorCommunityMemberSchema>;

export type CreatorCommunityMembers = Readonly<{
  count: number;
  members: CreatorCommunityMember[];
}>;
