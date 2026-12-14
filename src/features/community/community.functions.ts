import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { nonThrowingTypedPassthrough } from "../shared/contracts";
import { withSafeHandler } from "../shared/safe-handler";
import {
  actionCompletionSchema,
  categoryIdSchema,
  commentIdSchema,
  commentSchema,
  communityFeedSchema,
  communityIdSchema,
  communityIdentitySchema,
  communityLinkSchema,
  communityProfileSchema,
  communityRulesSchema,
  courseBrandingSchema,
  createCommunityPostSchema,
  joinWithAnswersSchema,
  lessonReleaseSchema,
  levelRewardDeleteSchema,
  levelRewardSchema,
  linkIdSchema,
  membershipDecisionSchema,
  membershipQuerySchema,
  membershipRequestSchema,
  membershipQuestionSchema,
  pinPostSchema,
  postCategorySchema,
  questionIdSchema,
  reactionSchema,
  updateCommunityPostSchema,
  updateMembershipQuestionSchema,
  updatePostCategorySchema,
} from "./contracts";

const noInput = z.object({});

export const getCommunityFeed = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(communityFeedSchema, async ({ data }) => {
      const { getCommunityFeed: load } =
        await import("../../server/services/community-content.service.server");
      return load(data.communityId, data.limit ?? 30);
    }),
  );

export const getCommunityPostThread = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(z.object({ postId: z.string().uuid() }), async ({ data }) => {
      const { getCommunityPostThread: load } =
        await import("../../server/services/community-content.service.server");
      return load(data.postId);
    }),
  );

export const getCommunityBranding = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(communityIdSchema, async ({ data }) => {
      const { getCommunityBranding: load } =
        await import("../../server/services/community-content.service.server");
      return load(data.communityId);
    }),
  );

export const getCommunityJoinQuestions = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(communityIdSchema, async ({ data }) => {
      const { getCommunityJoinQuestions: load } =
        await import("../../server/services/community-content.service.server");
      return load(data.communityId);
    }),
  );

export const getCommunityLinks = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(communityIdSchema, async ({ data }) => {
      const { getCommunityLinks: load } =
        await import("../../server/services/community-content.service.server");
      return load(data.communityId);
    }),
  );

export const getCommunityLevelRewards = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(communityIdSchema, async ({ data }) => {
      const { getCommunityLevelRewards: load } =
        await import("../../server/services/community-content.service.server");
      return load(data.communityId);
    }),
  );

export const getCommunityPostCategories = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(communityIdSchema, async ({ data }) => {
      const { getCommunityPostCategories: load } =
        await import("../../server/services/community-content.service.server");
      return load(data.communityId);
    }),
  );

export const publishCommunityPost = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(createCommunityPostSchema, async ({ data, requestId }) => {
      const { publishCommunityPost: publish } =
        await import("../../server/services/community-content.service.server");
      return publish(
        {
          communityId: data.communityId,
          title: data.title ?? "",
          body: data.body,
          categoryId: data.categoryId ?? null,
          isAction: data.isAction ?? false,
          actionPrompt: data.actionPrompt ?? "",
          isPinned: data.isPinned ?? false,
        },
        requestId,
      );
    }),
  );

export const updateCommunityPost = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(updateCommunityPostSchema, async ({ data, requestId }) => {
      const { updateCommunityPost: update } =
        await import("../../server/services/community-content.service.server");
      return update(
        {
          postId: data.postId,
          title: data.title ?? "",
          body: data.body,
          categoryId: data.categoryId ?? null,
          actionPrompt: data.actionPrompt ?? "",
        },
        requestId,
      );
    }),
  );

export const deleteCommunityPost = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(z.object({ postId: z.string().uuid() }), async ({ data, requestId }) => {
      const { deleteCommunityPost: remove } =
        await import("../../server/services/community-content.service.server");
      return remove(data.postId, requestId);
    }),
  );

export const setCommunityPostPinned = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(pinPostSchema, async ({ data, requestId }) => {
      const { setCommunityPostPinned: pin } =
        await import("../../server/services/community-content.service.server");
      return pin(data.postId, data.pinned, requestId);
    }),
  );

export const toggleCommunityPostReaction = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(reactionSchema, async ({ data, requestId }) => {
      const { toggleCommunityPostReaction: toggle } =
        await import("../../server/services/community-content.service.server");
      return toggle(data.postId, data.emoji, requestId);
    }),
  );

export const setCommunityPostActionCompletion = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(actionCompletionSchema, async ({ data, requestId }) => {
      const { setCommunityPostActionCompletion: complete } =
        await import("../../server/services/community-content.service.server");
      return complete(data.postId, data.completed, requestId);
    }),
  );

export const addCommunityComment = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(commentSchema, async ({ data, requestId }) => {
      const { addCommunityComment: add } =
        await import("../../server/services/community-content.service.server");
      return add(data.postId, data.body, requestId);
    }),
  );

export const deleteCommunityComment = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(commentIdSchema, async ({ data, requestId }) => {
      const { deleteCommunityComment: remove } =
        await import("../../server/services/community-content.service.server");
      return remove(data.commentId, requestId);
    }),
  );

export const joinCommunityWithAnswers = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(joinWithAnswersSchema, async ({ data, requestId }) => {
      const { joinCommunityWithAnswers: join } =
        await import("../../server/services/community-content.service.server");
      return join(data.communityId, data.answers, requestId);
    }),
  );

export const requestCommunityMembership = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(membershipRequestSchema, async ({ data, requestId }) => {
      const { requestMembership: request } =
        await import("../../server/services/community-content.service.server");
      return request(
        {
          communityId: data.communityId,
          answers: data.answers ?? {},
          message: data.message ?? "",
        },
        requestId,
      );
    }),
  );

export const getMyCommunityMembership = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(membershipQuerySchema, async ({ data }) => {
      const { getMyMembership: read } =
        await import("../../server/services/community-content.service.server");
      return read(data.communityId);
    }),
  );

export const listMembershipRequests = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(membershipQuerySchema, async ({ data }) => {
      const { listMembershipRequests: read } =
        await import("../../server/services/community-content.service.server");
      return read(data.communityId);
    }),
  );

export const decideMembershipRequest = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(membershipDecisionSchema, async ({ data, requestId }) => {
      const { decideMembershipRequest: decide } =
        await import("../../server/services/community-content.service.server");
      return decide(data.membershipId, data.approve, requestId);
    }),
  );

export const updateCommunityProfile = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(communityProfileSchema, async ({ data, requestId }) => {
      const { updateCommunityProfile: update } =
        await import("../../server/services/community-content.service.server");
      return update(
        {
          communityId: data.communityId,
          coverUrl: data.coverUrl ?? null,
          iconUrl: data.iconUrl ?? null,
          logoUrl: data.logoUrl ?? null,
          aboutBody: data.aboutBody ?? "",
          groupColor: data.groupColor ?? "#4338ca",
          keywords: data.keywords ?? [],
          welcomeMessage: data.welcomeMessage ?? "",
          welcomeEnabled: data.welcomeEnabled ?? true,
        },
        requestId,
      );
    }),
  );

export const updateCommunityIdentity = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(communityIdentitySchema, async ({ data, requestId }) => {
      const { updateCommunityIdentity: update } =
        await import("../../server/services/creator.service.server");
      return update(
        {
          communityId: data.communityId,
          tagline: data.tagline,
          description: data.description,
          privacy: data.privacy,
          joinPolicy: data.joinPolicy,
          accentHue: data.accentHue,
          languages: data.languages,
          categoryId: data.categoryId ?? null,
        },
        requestId,
      );
    }),
  );

export const updateCommunityRules = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(communityRulesSchema, async ({ data, requestId }) => {
      const { updateCommunityRules: update } =
        await import("../../server/services/community-content.service.server");
      return update({ communityId: data.communityId, rules: data.rules }, requestId);
    }),
  );

export const createPostCategory = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(postCategorySchema, async ({ data, requestId }) => {
      const { createPostCategory: create } =
        await import("../../server/services/community-content.service.server");
      return create(
        {
          communityId: data.communityId,
          name: data.name,
          emoji: data.emoji ?? "💬",
          postingPermission: data.postingPermission ?? "anyone",
        },
        requestId,
      );
    }),
  );

export const updatePostCategory = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(updatePostCategorySchema, async ({ data, requestId }) => {
      const { updatePostCategory: update } =
        await import("../../server/services/community-content.service.server");
      return update(
        {
          categoryId: data.categoryId,
          name: data.name,
          emoji: data.emoji ?? "💬",
          postingPermission: data.postingPermission ?? "anyone",
        },
        requestId,
      );
    }),
  );

export const deletePostCategory = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(categoryIdSchema, async ({ data, requestId }) => {
      const { deletePostCategory: remove } =
        await import("../../server/services/community-content.service.server");
      return remove(data.categoryId, requestId);
    }),
  );

export const addMembershipQuestion = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(membershipQuestionSchema, async ({ data, requestId }) => {
      const { addMembershipQuestion: add } =
        await import("../../server/services/community-content.service.server");
      return add(
        {
          communityId: data.communityId,
          prompt: data.prompt,
          kind: data.kind ?? "text",
          options: data.options ?? [],
          required: data.required ?? true,
        },
        requestId,
      );
    }),
  );

export const updateMembershipQuestion = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(updateMembershipQuestionSchema, async ({ data, requestId }) => {
      const { updateMembershipQuestion: update } =
        await import("../../server/services/community-content.service.server");
      return update(
        {
          questionId: data.questionId,
          prompt: data.prompt,
          kind: data.kind ?? "text",
          options: data.options ?? [],
          required: data.required ?? true,
        },
        requestId,
      );
    }),
  );

export const deleteMembershipQuestion = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(questionIdSchema, async ({ data, requestId }) => {
      const { deleteMembershipQuestion: remove } =
        await import("../../server/services/community-content.service.server");
      return remove(data.questionId, requestId);
    }),
  );

export const upsertCommunityLink = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(communityLinkSchema, async ({ data, requestId }) => {
      const { upsertCommunityLink: upsert } =
        await import("../../server/services/community-content.service.server");
      return upsert(
        {
          communityId: data.communityId,
          linkId: data.linkId ?? null,
          label: data.label,
          url: data.url,
          visibility: data.visibility ?? "members",
          position: data.position ?? null,
        },
        requestId,
      );
    }),
  );

export const deleteCommunityLink = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(linkIdSchema, async ({ data, requestId }) => {
      const { deleteCommunityLink: remove } =
        await import("../../server/services/community-content.service.server");
      return remove(data.linkId, requestId);
    }),
  );

export const setCommunityLevelReward = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(levelRewardSchema, async ({ data, requestId }) => {
      const { setCommunityLevelReward: save } =
        await import("../../server/services/community-content.service.server");
      return save(
        { communityId: data.communityId, level: data.level, reward: data.reward },
        requestId,
      );
    }),
  );

export const deleteCommunityLevelReward = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(levelRewardDeleteSchema, async ({ data, requestId }) => {
      const { deleteCommunityLevelReward: remove } =
        await import("../../server/services/community-content.service.server");
      return remove(data.communityId, data.level, requestId);
    }),
  );

export const updateCourseBranding = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(courseBrandingSchema, async ({ data, requestId }) => {
      const { updateCourseBranding: update } =
        await import("../../server/services/community-content.service.server");
      return update(
        {
          courseId: data.courseId,
          coverUrl: data.coverUrl ?? null,
          accessLevel: data.accessLevel ?? 0,
        },
        requestId,
      );
    }),
  );

export const setLessonRelease = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(lessonReleaseSchema, async ({ data, requestId }) => {
      const { setLessonRelease: save } =
        await import("../../server/services/community-content.service.server");
      return save({ lessonId: data.lessonId, unlockAfterDays: data.unlockAfterDays }, requestId);
    }),
  );
