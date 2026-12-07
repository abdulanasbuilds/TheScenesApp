import { describe, expect, test } from "bun:test";
import {
  actionCompletionSchema,
  commentIdSchema,
  commentSchema,
  communityIdentitySchema,
  communityLinkSchema,
  communityProfileSchema,
  courseBrandingSchema,
  createCommunityPostSchema,
  joinWithAnswersSchema,
  lessonReleaseSchema,
  levelRewardSchema,
  membershipQuestionSchema,
  postCategorySchema,
  reactionSchema,
  updateMembershipQuestionSchema,
  updatePostCategorySchema,
} from "../../src/features/community/contracts";

const communityId = "3f1c2f4a-1111-4a2b-8c3d-4e5f60718293";
const postId = "9a2b3c4d-2222-4e5f-8a9b-0c1d2e3f4051";
const commentId = "1b2c3d4e-3333-4f60-9a8b-1c2d3e4f5062";
const questionId = "7c8d9e0f-4444-4a5b-9c6d-7e8f90a1b2c3";
const categoryId = "5a6b7c8d-5555-4a6b-8c7d-9e0f1a2b3c4d";

describe("community parity contracts", () => {
  test("post requires a body and rejects an empty one", () => {
    expect(
      createCommunityPostSchema.safeParse({ communityId, body: "First post", title: null }).success,
    ).toBe(true);
    expect(createCommunityPostSchema.safeParse({ communityId, body: "" }).success).toBe(false);
  });

  test("a post can reference a category and an action prompt", () => {
    const parsed = createCommunityPostSchema.safeParse({
      communityId,
      body: "Introduce yourself",
      categoryId,
      isAction: true,
      actionPrompt: "Say hello",
    });
    expect(parsed.success).toBe(true);
  });

  test("categories need a name and a known permission", () => {
    expect(
      postCategorySchema.safeParse({
        communityId,
        name: "Build logs",
        emoji: "🛠️",
        postingPermission: "admins",
      }).success,
    ).toBe(true);
    expect(
      postCategorySchema.safeParse({
        communityId,
        name: "Build logs",
        postingPermission: "nobody",
      }).success,
    ).toBe(false);
  });

  test("category updates carry their id", () => {
    expect(
      updatePostCategorySchema.safeParse({
        categoryId,
        name: "Notes",
        postingPermission: "anyone",
      }).success,
    ).toBe(true);
  });

  test("reactions accept a single emoji", () => {
    expect(reactionSchema.safeParse({ postId, emoji: "🎉" }).success).toBe(true);
    expect(reactionSchema.safeParse({ postId, emoji: "" }).success).toBe(false);
  });

  test("action completion needs a post and a completed flag", () => {
    expect(actionCompletionSchema.safeParse({ postId, completed: true }).success).toBe(true);
    expect(actionCompletionSchema.safeParse({ postId, completed: "yes" }).success).toBe(false);
  });

  test("comments need between two and two thousand characters", () => {
    expect(commentSchema.safeParse({ postId, body: "ok" }).success).toBe(true);
    expect(commentSchema.safeParse({ postId, body: "a" }).success).toBe(false);
    expect(commentSchema.safeParse({ postId, body: "a".repeat(2001) }).success).toBe(false);
    expect(commentIdSchema.safeParse({ commentId }).success).toBe(true);
  });

  test("joining with answers maps question ids to answer strings", () => {
    expect(
      joinWithAnswersSchema.safeParse({
        communityId,
        answers: { [questionId]: "Because I am building a course" },
      }).success,
    ).toBe(true);
    expect(joinWithAnswersSchema.safeParse({ communityId, answers: [] }).success).toBe(false);
  });

  test("membership questions validate their answer kind", () => {
    expect(
      membershipQuestionSchema.safeParse({
        communityId,
        prompt: "What are you building?",
        kind: "text",
        required: true,
      }).success,
    ).toBe(true);
    expect(
      membershipQuestionSchema.safeParse({
        communityId,
        prompt: "Pick one",
        kind: "ranking",
      }).success,
    ).toBe(false);
  });

  test("membership question updates include the question id", () => {
    expect(
      updateMembershipQuestionSchema.safeParse({
        questionId,
        prompt: "What are you building?",
        kind: "multiple_choice",
        options: ["A course", "A community"],
        required: false,
      }).success,
    ).toBe(true);
    expect(updateMembershipQuestionSchema.safeParse({ prompt: "No id" }).success).toBe(false);
  });

  test("identity changes never include a rename", () => {
    const parsed = communityIdentitySchema.safeParse({
      communityId,
      name: "Renamed",
      tagline: "Learn out loud",
    });
    // A rename key inside the payload must be rejected by the strict object.
    expect(parsed.success).toBe(false);
  });

  test("profiles accept branding fields and eight keywords at most", () => {
    expect(
      communityProfileSchema.safeParse({
        communityId,
        aboutBody: "What happens here.",
        groupColor: "#4338ca",
        keywords: ["film", "sound"],
        welcomeEnabled: true,
        welcomeMessage: "Start with the pinned post.",
      }).success,
    ).toBe(true);
    expect(
      communityProfileSchema.safeParse({
        communityId,
        keywords: ["1", "2", "3", "4", "5", "6", "7", "8", "9"],
      }).success,
    ).toBe(false);
  });

  test("links must be absolute http(s) addresses", () => {
    expect(
      communityLinkSchema.safeParse({
        communityId,
        label: "Notion",
        url: "https://notion.so/page",
        visibility: "members",
      }).success,
    ).toBe(true);
    expect(
      communityLinkSchema.safeParse({
        communityId,
        label: "Bad",
        url: "javascript:alert(1)",
        visibility: "public",
      }).success,
    ).toBe(false);
  });

  test("level rewards require a positive level", () => {
    expect(
      levelRewardSchema.safeParse({ communityId, level: 3, reward: "Office hours" }).success,
    ).toBe(true);
    expect(levelRewardSchema.safeParse({ communityId, level: 0, reward: "Nope" }).success).toBe(
      false,
    );
  });

  test("course branding caps the access level", () => {
    expect(
      courseBrandingSchema.safeParse({ courseId: postId, coverUrl: null, accessLevel: 0 }).success,
    ).toBe(true);
    expect(courseBrandingSchema.safeParse({ courseId: postId, accessLevel: 101 }).success).toBe(
      false,
    );
  });

  test("lesson release is a bounded number of days", () => {
    expect(lessonReleaseSchema.safeParse({ lessonId: postId, unlockAfterDays: 7 }).success).toBe(
      true,
    );
    expect(lessonReleaseSchema.safeParse({ lessonId: postId, unlockAfterDays: -1 }).success).toBe(
      false,
    );
    expect(lessonReleaseSchema.safeParse({ lessonId: postId, unlockAfterDays: 400 }).success).toBe(
      false,
    );
  });
});
