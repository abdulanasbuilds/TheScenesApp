import "@tanstack/react-start/server-only";
import { applyPrivateNoStoreResponse } from "../http/errors.server";
import {
  CommunityContentRepository,
  type CommunityBranding,
  type CommunityFeed,
  type CommunityLink,
  type CommunityPostThread,
  type LevelReward,
  type MembershipQuestion,
  type MembershipRequest,
  type MyMembership,
} from "../repositories/community-content.repository.server";
import {
  CommunityCommandRepository,
  type CommandResult,
} from "../repositories/community-command.repository.server";
import { getVerifiedPrincipal } from "../supabase/auth.server";
import { createRequestSupabaseClient } from "../supabase/server-client.server";
import { PublicAppError } from "../../features/shared/safe-handler";
import { assertRateLimit, consumeRateLimit } from "../security/rate-limit.server";

export type MutationResult = Readonly<{ changed: boolean; postId?: string; active?: boolean }>;

function mapFailure(result: CommandResult, fallback: string): never {
  switch (result.code) {
    case "not_authenticated":
      throw new PublicAppError("UNAUTHENTICATED", "Sign in to continue.");
    case "forbidden":
      throw new PublicAppError("FORBIDDEN", "You do not have permission to do that here.");
    case "not_found":
      throw new PublicAppError("NOT_FOUND", "That item no longer exists.");
    case "invalid":
      throw new PublicAppError("VALIDATION", "Please check the information and try again.");
    case "answers_required":
      throw new PublicAppError("VALIDATION", "Answer the required questions before joining.");
    case "conflict":
      throw new PublicAppError("CONFLICT", "That change conflicts with the current state.");
    default:
      throw new PublicAppError("UNAVAILABLE", fallback);
  }
}

function success(result: CommandResult): MutationResult {
  return {
    changed: result.changed,
    ...(result.postId ? { postId: result.postId } : {}),
    ...(typeof result.active === "boolean" ? { active: result.active } : {}),
  };
}

async function requirePrincipal(): Promise<{ userId: string }> {
  const principal = await getVerifiedPrincipal();
  if (!principal) throw new PublicAppError("UNAUTHENTICATED", "Sign in to continue.");
  return principal;
}

async function withWriteLimit(subjectNote: string) {
  const principal = await requirePrincipal();
  assertRateLimit(await consumeRateLimit("account-write", principal.userId), subjectNote);
  return principal;
}

async function withCreatorLimit(subjectNote: string) {
  const principal = await requirePrincipal();
  assertRateLimit(await consumeRateLimit("creator-write", principal.userId), subjectNote);
  return principal;
}

export async function getCommunityFeed(communityId: string, limit = 30): Promise<CommunityFeed> {
  applyPrivateNoStoreResponse();
  const principal = await requirePrincipal();
  const client = createRequestSupabaseClient();
  return new CommunityContentRepository(client).findFeed(communityId, principal.userId, limit);
}

export async function getCommunityPostThread(postId: string): Promise<CommunityPostThread | null> {
  applyPrivateNoStoreResponse();
  const principal = await requirePrincipal();
  const client = createRequestSupabaseClient();
  return new CommunityContentRepository(client).findPostThread(postId, principal.userId);
}

export async function getCommunityBranding(communityId: string): Promise<CommunityBranding | null> {
  applyPrivateNoStoreResponse();
  const client = createRequestSupabaseClient();
  return new CommunityContentRepository(client).findBranding(communityId);
}

export async function getCommunityJoinQuestions(
  communityId: string,
): Promise<MembershipQuestion[]> {
  applyPrivateNoStoreResponse();
  const client = createRequestSupabaseClient();
  return new CommunityContentRepository(client).listMembershipQuestions(communityId);
}

export async function getCommunityLinks(communityId: string): Promise<CommunityLink[]> {
  applyPrivateNoStoreResponse();
  const client = createRequestSupabaseClient();
  return new CommunityContentRepository(client).listLinks(communityId);
}

export async function getCommunityLevelRewards(communityId: string): Promise<LevelReward[]> {
  applyPrivateNoStoreResponse();
  const client = createRequestSupabaseClient();
  return new CommunityContentRepository(client).listLevelRewards(communityId);
}

export async function getCommunityPostCategories(communityId: string) {
  applyPrivateNoStoreResponse();
  const client = createRequestSupabaseClient();
  return new CommunityContentRepository(client).listPostCategories(communityId);
}

export async function publishCommunityPost(
  input: {
    communityId: string;
    title: string;
    body: string;
    categoryId: string | null;
    isAction: boolean;
    actionPrompt: string;
    isPinned: boolean;
  },
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withWriteLimit("Please wait before posting again.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).publishPost({
    communityId: input.communityId,
    title: input.title || null,
    body: input.body,
    categoryId: input.categoryId,
    isAction: input.isAction,
    actionPrompt: input.actionPrompt || null,
    isPinned: input.isPinned,
    requestId,
  });
  if (!result.ok) mapFailure(result, "Could not publish the post. Please try again.");
  return success(result);
}

export async function updateCommunityPost(
  input: {
    postId: string;
    title: string;
    body: string;
    categoryId: string | null;
    actionPrompt: string;
  },
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withWriteLimit("Please wait before editing again.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).updatePost({
    postId: input.postId,
    title: input.title || null,
    body: input.body,
    categoryId: input.categoryId,
    actionPrompt: input.actionPrompt || null,
    requestId,
  });
  if (!result.ok) mapFailure(result, "Could not save the post. Please try again.");
  return success(result);
}

export async function deleteCommunityPost(
  postId: string,
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withWriteLimit("Please wait before deleting another post.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).deletePost(postId, requestId);
  if (!result.ok) mapFailure(result, "Could not delete the post. Please try again.");
  return success(result);
}

export async function setCommunityPostPinned(
  postId: string,
  pinned: boolean,
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withCreatorLimit("Please wait before changing pins.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).setPinned(postId, pinned, requestId);
  if (!result.ok) mapFailure(result, "Could not update the pin. Please try again.");
  return success(result);
}

export async function toggleCommunityPostReaction(
  postId: string,
  emoji: string,
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withWriteLimit("Please wait before reacting again.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).toggleReaction(
    postId,
    emoji,
    requestId,
  );
  if (!result.ok) mapFailure(result, "Could not save the reaction. Please try again.");
  return success(result);
}

export async function setCommunityPostActionCompletion(
  postId: string,
  completed: boolean,
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withWriteLimit("Please wait before updating progress.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).setActionCompletion(
    postId,
    completed,
    requestId,
  );
  if (!result.ok) mapFailure(result, "Could not update progress. Please try again.");
  return success(result);
}

export async function addCommunityComment(
  postId: string,
  body: string,
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withWriteLimit("Please wait before replying again.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).createComment(
    postId,
    body,
    requestId,
  );
  if (!result.ok) mapFailure(result, "Could not post the reply. Please try again.");
  return success(result);
}

export async function deleteCommunityComment(
  commentId: string,
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withWriteLimit("Please wait before deleting another reply.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).deleteComment(commentId, requestId);
  if (!result.ok) mapFailure(result, "Could not delete the reply. Please try again.");
  return success(result);
}

export async function joinCommunityWithAnswers(
  communityId: string,
  answers: Record<string, string>,
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  const principal = await requirePrincipal();
  assertRateLimit(
    await consumeRateLimit("community-join", principal.userId),
    "Please wait before joining another community.",
  );
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).joinWithAnswers(
    communityId,
    answers,
    requestId,
  );
  if (!result.ok) {
    if (result.code === "not_authenticated") {
      throw new PublicAppError("UNAUTHENTICATED", "Sign in to join a community.");
    }
    if (result.code === "answers_required" || result.code === "invalid") {
      throw new PublicAppError("VALIDATION", "Answer the required questions before joining.");
    }
    throw new PublicAppError("NOT_FOUND", "Community not found or not open to join.");
  }
  return { changed: result.changed };
}

export async function updateCommunityProfile(
  input: {
    communityId: string;
    coverUrl: string | null;
    iconUrl: string | null;
    logoUrl: string | null;
    aboutBody: string;
    groupColor: string;
    keywords: string[];
    welcomeMessage: string;
    welcomeEnabled: boolean;
  },
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withCreatorLimit("Please wait before saving branding changes.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).updateProfile({
    ...input,
    requestId,
  });
  if (!result.ok) mapFailure(result, "Could not save the community profile. Please try again.");
  return success(result);
}

export async function updateCommunityRules(
  input: { communityId: string; rules: string },
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withCreatorLimit("Please wait before saving rules.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).updateRules({
    ...input,
    requestId,
  });
  if (!result.ok) mapFailure(result, "Could not save the rules. Please try again.");
  return success(result);
}

/** The caller's own membership state for a public community page. Never throws for signed-out users. */
export async function getMyMembership(communityId: string): Promise<MyMembership> {
  applyPrivateNoStoreResponse();
  const principal = await getVerifiedPrincipal();
  if (!principal) return { status: null, role: null };
  try {
    return await new CommunityContentRepository(createRequestSupabaseClient()).getMyMembership(
      communityId,
    );
  } catch {
    return { status: null, role: null };
  }
}

export async function listMembershipRequests(communityId: string): Promise<MembershipRequest[]> {
  applyPrivateNoStoreResponse();
  await requirePrincipal();
  return new CommunityContentRepository(createRequestSupabaseClient()).listMembershipRequests(
    communityId,
  );
}

export async function requestMembership(
  input: { communityId: string; answers: Record<string, string>; message: string },
  requestId: string,
): Promise<{ changed: boolean; status: string }> {
  applyPrivateNoStoreResponse();
  const principal = await requirePrincipal();
  assertRateLimit(
    await consumeRateLimit("community-join", principal.userId),
    "Please wait before requesting to join another community.",
  );
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).requestMembership({
    communityId: input.communityId,
    answers: input.answers,
    message: input.message || null,
    requestId,
  });
  if (!result.ok) {
    if (result.code === "not_authenticated") {
      throw new PublicAppError("UNAUTHENTICATED", "Sign in to request membership.");
    }
    if (result.code === "answers_required" || result.code === "invalid") {
      throw new PublicAppError("VALIDATION", "Answer the required questions before requesting.");
    }
    if (result.code === "forbidden") {
      throw new PublicAppError("FORBIDDEN", "You cannot request membership in this community.");
    }
    throw new PublicAppError("NOT_FOUND", "Community not found or not open to requests.");
  }
  return { changed: result.changed, status: result.status ?? "pending" };
}

export async function decideMembershipRequest(
  membershipId: string,
  approve: boolean,
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withCreatorLimit("Please wait before deciding another request.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).decideMembershipRequest(
    membershipId,
    approve,
    requestId,
  );
  if (!result.ok) mapFailure(result, "Could not save the decision. Please try again.");
  return success(result);
}

export async function createPostCategory(
  input: {
    communityId: string;
    name: string;
    emoji: string;
    postingPermission: "anyone" | "admins";
  },
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withCreatorLimit("Please wait before adding another category.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).createCategory({
    ...input,
    requestId,
  });
  if (!result.ok) mapFailure(result, "Could not add the category. Please try again.");
  return success(result);
}

export async function updatePostCategory(
  input: {
    categoryId: string;
    name: string;
    emoji: string;
    postingPermission: "anyone" | "admins";
  },
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withCreatorLimit("Please wait before saving category changes.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).updateCategory({
    ...input,
    requestId,
  });
  if (!result.ok) mapFailure(result, "Could not save the category. Please try again.");
  return success(result);
}

export async function deletePostCategory(
  categoryId: string,
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withCreatorLimit("Please wait before deleting another category.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).deleteCategory(categoryId, requestId);
  if (!result.ok) mapFailure(result, "Could not delete the category. Please try again.");
  return success(result);
}

export async function addMembershipQuestion(
  input: {
    communityId: string;
    prompt: string;
    kind: "text" | "multiple_choice";
    options: string[];
    required: boolean;
  },
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withCreatorLimit("Please wait before adding another question.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).addQuestion({ ...input, requestId });
  if (!result.ok) mapFailure(result, "Could not add the question. Please try again.");
  return success(result);
}

export async function updateMembershipQuestion(
  input: {
    questionId: string;
    prompt: string;
    kind: "text" | "multiple_choice";
    options: string[];
    required: boolean;
  },
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withCreatorLimit("Please wait before editing another question.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).updateQuestion({
    ...input,
    requestId,
  });
  if (!result.ok) mapFailure(result, "Could not update the question. Please try again.");
  return success(result);
}

export async function deleteMembershipQuestion(
  questionId: string,
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withCreatorLimit("Please wait before removing another question.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).deleteQuestion(questionId, requestId);
  if (!result.ok) mapFailure(result, "Could not remove the question. Please try again.");
  return success(result);
}

export async function upsertCommunityLink(
  input: {
    communityId: string;
    linkId: string | null;
    label: string;
    url: string;
    visibility: "public" | "members";
    position: number | null;
  },
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withCreatorLimit("Please wait before saving another link.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).upsertLink({ ...input, requestId });
  if (!result.ok) mapFailure(result, "Could not save the link. Please try again.");
  return success(result);
}

export async function deleteCommunityLink(
  linkId: string,
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withCreatorLimit("Please wait before removing another link.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).deleteLink(linkId, requestId);
  if (!result.ok) mapFailure(result, "Could not remove the link. Please try again.");
  return success(result);
}

export async function setCommunityLevelReward(
  input: { communityId: string; level: number; reward: string },
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withCreatorLimit("Please wait before saving rewards.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).setLevelReward({
    ...input,
    requestId,
  });
  if (!result.ok) mapFailure(result, "Could not save the reward. Please try again.");
  return success(result);
}

export async function deleteCommunityLevelReward(
  communityId: string,
  level: number,
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withCreatorLimit("Please wait before changing rewards.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).deleteLevelReward(
    communityId,
    level,
    requestId,
  );
  if (!result.ok) mapFailure(result, "Could not remove the reward. Please try again.");
  return success(result);
}

export async function updateCourseBranding(
  input: { courseId: string; coverUrl: string | null; accessLevel: number },
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withCreatorLimit("Please wait before saving course changes.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).updateCourseBranding({
    ...input,
    requestId,
  });
  if (!result.ok) mapFailure(result, "Could not save the course. Please try again.");
  return success(result);
}

export async function setLessonRelease(
  input: { lessonId: string; unlockAfterDays: number },
  requestId: string,
): Promise<MutationResult> {
  applyPrivateNoStoreResponse();
  await withCreatorLimit("Please wait before saving lesson scheduling.");
  const client = createRequestSupabaseClient();
  const result = await new CommunityCommandRepository(client).setLessonRelease({
    ...input,
    requestId,
  });
  if (!result.ok) mapFailure(result, "Could not save the lesson schedule. Please try again.");
  return success(result);
}
