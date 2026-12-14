import { z } from "zod";

/**
 * Contracts for the connected community surface: feed, categories, posts, reactions, join
 * screening, branding, links, rewards and the course/lesson release controls.
 *
 * These describe requests only. Authorization is enforced by RLS and the database command
 * functions; a schema here never grants a privilege.
 */

export const communityIdSchema = z.object({
  communityId: z.string().uuid("Community ID must be a valid UUID."),
});

export const communityFeedSchema = z.object({
  communityId: z.string().uuid("Community ID must be a valid UUID."),
  limit: z.number().int().min(1).max(50).optional(),
});

export const communityPostSchema = communityIdSchema.extend({
  postId: z.string().uuid(),
});

const optionalHttpsUrl = z
  .string()
  .trim()
  .max(500)
  .refine((value) => value.length === 0 || /^https:\/\//.test(value), {
    message: "Use a secure https:// address.",
  });

export const postCategorySchema = communityIdSchema.extend({
  name: z.string().trim().min(1).max(40),
  emoji: z.string().trim().max(8).optional(),
  postingPermission: z.enum(["anyone", "admins"]).optional(),
});

export const updatePostCategorySchema = z.object({
  categoryId: z.string().uuid(),
  name: z.string().trim().min(1).max(40),
  emoji: z.string().trim().max(8).optional(),
  postingPermission: z.enum(["anyone", "admins"]).optional(),
});

export const categoryIdSchema = z.object({ categoryId: z.string().uuid() });

export const createCommunityPostSchema = communityIdSchema.extend({
  title: z.string().trim().max(180).nullable().optional(),
  body: z.string().trim().min(1).max(8000),
  categoryId: z.string().uuid().nullable().optional(),
  isAction: z.boolean().optional(),
  actionPrompt: z.string().trim().max(280).optional(),
  isPinned: z.boolean().optional(),
});

export const updateCommunityPostSchema = createCommunityPostSchema.extend({
  postId: z.string().uuid(),
});

export const pinPostSchema = z.object({
  postId: z.string().uuid(),
  pinned: z.boolean(),
});

export const reactionSchema = z.object({
  postId: z.string().uuid(),
  emoji: z.string().trim().min(1).max(8),
});

export const actionCompletionSchema = z.object({
  postId: z.string().uuid(),
  completed: z.boolean(),
});

export const commentSchema = z.object({
  postId: z.string().uuid(),
  body: z.string().trim().min(2).max(2000),
});

export const commentIdSchema = z.object({ commentId: z.string().uuid() });

export const joinWithAnswersSchema = communityIdSchema.extend({
  answers: z.record(z.string().uuid(), z.string().trim().max(1000)).default({}),
});

export const membershipQuestionSchema = communityIdSchema.extend({
  prompt: z.string().trim().min(2).max(200),
  kind: z.enum(["text", "multiple_choice"]).optional(),
  options: z.array(z.string().trim().min(1).max(60)).max(10).optional(),
  required: z.boolean().optional(),
});

export const questionIdSchema = z.object({ questionId: z.string().uuid() });

export const updateMembershipQuestionSchema = membershipQuestionSchema
  .omit({ communityId: true })
  .extend({
    questionId: z.string().uuid(),
  });

/**
 * Editable community identity. The command writes every field it receives, so the studio always
 * submits the complete set it read back rather than a partial patch. There is no rename here:
 * the slug is public and renaming is not part of this surface.
 */
export const communityIdentitySchema = communityIdSchema.extend({
  tagline: z.string().trim().min(1, "Add a one-line tagline.").max(160),
  description: z.string().trim().min(1, "Describe who this community is for.").max(4000),
  privacy: z.enum(["public", "private"]),
  joinPolicy: z.enum(["open", "invite"]),
  accentHue: z.number().int().min(0).max(359),
  languages: z.array(z.string().trim().min(1).max(16)).min(1).max(8),
  categoryId: z.string().uuid().nullable().optional(),
});

export const communityProfileSchema = communityIdSchema.extend({
  coverUrl: optionalHttpsUrl.nullable().optional(),
  iconUrl: optionalHttpsUrl.nullable().optional(),
  logoUrl: optionalHttpsUrl.nullable().optional(),
  aboutBody: z.string().trim().max(6000).optional(),
  groupColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Use a six-digit hex colour.")
    .optional(),
  keywords: z.array(z.string().trim().min(2).max(30)).max(8).optional(),
  welcomeMessage: z.string().trim().max(1000).optional(),
  welcomeEnabled: z.boolean().optional(),
});

export const communityRulesSchema = communityIdSchema.extend({
  rules: z.string().trim().max(4000),
});

export const membershipRequestSchema = communityIdSchema.extend({
  answers: z.record(z.string(), z.string()).optional(),
  message: z.string().trim().max(1000).optional(),
});

export const membershipDecisionSchema = z.object({
  membershipId: z.string().uuid(),
  approve: z.boolean(),
});

export const membershipQuerySchema = communityIdSchema;

export const myMembershipResultSchema = z.object({
  ok: z.boolean(),
  status: z
    .enum(["active", "invited", "pending", "paused", "banned", "left"])
    .nullable()
    .default(null),
  role: z.string().nullable().optional(),
});

export const membershipRequestListSchema = z.object({
  ok: z.boolean(),
  requests: z
    .array(
      z.object({
        id: z.string(),
        userId: z.string(),
        displayName: z.string(),
        handle: z.string(),
        avatarUrl: z.string().nullable(),
        message: z.string().nullable().default(null),
        requestedAt: z.string().nullable().default(null),
        answers: z
          .array(z.object({ questionId: z.string(), prompt: z.string(), answer: z.string() }))
          .default([]),
      }),
    )
    .default([]),
});

export const membershipRequestResultSchema = z.object({
  ok: z.boolean(),
  changed: z.boolean().optional(),
  status: z.enum(["active", "pending", "left"]).optional(),
  code: z.string().optional(),
});

export const communityLinkSchema = communityIdSchema.extend({
  linkId: z.string().uuid().nullable().optional(),
  label: z.string().trim().min(1).max(60),
  url: z
    .string()
    .trim()
    .url()
    .max(500)
    .refine((value) => value.startsWith("https://"), {
      message: "Use a secure https:// address.",
    }),
  visibility: z.enum(["public", "members"]).optional(),
  position: z.number().int().min(1).max(50).nullable().optional(),
});

export const linkIdSchema = z.object({ linkId: z.string().uuid() });

export const levelRewardSchema = communityIdSchema.extend({
  level: z.number().int().min(1).max(100),
  reward: z.string().trim().min(1).max(200),
});

export const levelRewardDeleteSchema = communityIdSchema.extend({
  level: z.number().int().min(1).max(100),
});

export const courseBrandingSchema = z.object({
  courseId: z.string().uuid(),
  coverUrl: optionalHttpsUrl.nullable().optional(),
  accessLevel: z.number().int().min(0).max(100).optional(),
});

export const lessonReleaseSchema = z.object({
  lessonId: z.string().uuid(),
  unlockAfterDays: z.number().int().min(0).max(365),
});

export type CommunityFeedInput = z.infer<typeof communityFeedSchema>;
export type CreateCommunityPostInput = z.infer<typeof createCommunityPostSchema>;
export type UpdateCommunityPostInput = z.infer<typeof updateCommunityPostSchema>;
export type PostCategoryInput = z.infer<typeof postCategorySchema>;
export type MembershipQuestionInput = z.infer<typeof membershipQuestionSchema>;
export type CommunityProfileInput = z.infer<typeof communityProfileSchema>;
export type CommunityLinkInput = z.infer<typeof communityLinkSchema>;
export type LevelRewardInput = z.infer<typeof levelRewardSchema>;
export type UpdateMembershipQuestionInput = z.infer<typeof updateMembershipQuestionSchema>;
export type CommunityIdentityInput = z.infer<typeof communityIdentitySchema>;
