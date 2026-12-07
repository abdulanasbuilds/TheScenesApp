import "@tanstack/react-start/server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "../../../db/database.types";
import { applyPrivateNoStoreResponse } from "../http/errors.server";
import { CreatorRepository } from "../repositories/creator.repository.server";
import { getVerifiedPrincipal } from "../supabase/auth.server";
import { createRequestSupabaseClient } from "../supabase/server-client.server";
import { PublicAppError } from "../../features/shared/safe-handler";
import { assertRateLimit, consumeRateLimit } from "../security/rate-limit.server";
import { isOwnMediaUrl } from "../storage/r2.server";
import { assertUploadRateLimit, uploadImage } from "./media.service.server";
import type {
  AddResourceInput,
  UploadCommunityBrandingInput,
  CreateCommunityInput,
  CreateCourseInput,
  CreateModuleInput,
  CreateLessonInput,
  CreatePostCommentInput,
  CreatePostInput,
  CreatorCommunityMembers,
  CreatorPosts,
  CreatorWorkspaceSnapshot,
  DeletePostCommentInput,
  DeletePostInput,
  UpdateCommunityInput,
  UpdateCourseInput,
  UpdateLessonInput,
  UpdatePostCommentInput,
  UpdatePostInput,
  UploadPostImageInput,
} from "../../features/creator/contracts";

/**
 * Creator publishing service.
 *
 * Every mutation is caller-bound at the database (auth.uid() is derived inside the command), the
 * caller must be a manager of the target workspace, and the result is re-read through RLS so the
 * studio always sees the committed state. A client never receives a write grant.
 */

const EMPTY_SNAPSHOT: CreatorWorkspaceSnapshot = {
  workspace: null,
  categories: [],
  community: null,
  courses: [],
};

/** Map a bounded database code onto the public, non-leaking error envelope. */
function mapFailure(code: string | undefined): PublicAppError {
  switch (code) {
    case "not_authenticated":
      return new PublicAppError("UNAUTHENTICATED", "Sign in to manage your creator workspace.");
    case "forbidden":
      return new PublicAppError("FORBIDDEN", "You do not have access to this workspace.");
    case "not_found":
      return new PublicAppError("NOT_FOUND", "That item no longer exists.");
    case "conflict":
      return new PublicAppError("CONFLICT", "That name is already taken. Try a different one.");
    case "in_use":
      return new PublicAppError(
        "CONFLICT",
        "Learners have completed this content, so it can't be removed. Unpublish or archive the course instead.",
      );
    case "empty":
      return new PublicAppError(
        "CONFLICT",
        "Add at least one lesson before publishing this course.",
      );
    case "invalid":
      return new PublicAppError(
        "UNAVAILABLE",
        "Some details are invalid. Review the form and try again.",
      );
    default:
      return new PublicAppError("UNAVAILABLE", "Could not save your changes. Please try again.");
  }
}

function mutationGuard(repo: CreatorRepository, result: { ok: boolean; code?: string }): void {
  if (!result.ok) throw mapFailure(result.code);
}

/**
 * Reject any post image that does not live on this deployment's own media origin. This keeps an
 * arbitrary external URL (or a tracking pixel) from being persisted on a post even if a crafted
 * request bypasses the composer.
 */
function assertOwnPostImage(imageUrl: string | null | undefined): void {
  if (imageUrl == null) return;
  if (!isOwnMediaUrl(imageUrl)) {
    throw new PublicAppError("VALIDATION", "That image address is not allowed.");
  }
}

function toJson(value: unknown): Json {
  return value as Json;
}

export async function getCreatorWorkspace(): Promise<CreatorWorkspaceSnapshot> {
  applyPrivateNoStoreResponse();
  const principal = await getVerifiedPrincipal();
  if (!principal) return EMPTY_SNAPSHOT;
  const repo = new CreatorRepository(createRequestSupabaseClient());
  return repo.findWorkspaceSnapshot();
}

/**
 * Member directory for the caller's community. Read-only and manager-scoped: the database function
 * re-derives the caller, so a member cannot read a directory they do not own.
 */
export async function getCommunityMembers(communityId: string): Promise<CreatorCommunityMembers> {
  applyPrivateNoStoreResponse();
  const principal = await getVerifiedPrincipal();
  if (!principal) throw new PublicAppError("UNAUTHENTICATED", "Sign in to view members.");
  const repo = new CreatorRepository(createRequestSupabaseClient());
  const result = await repo.listCommunityMembers(communityId);
  if (!result.ok) throw mapFailure(result.code);
  return { count: result.count, members: result.members };
}

type CreatorContext = Readonly<{ repo: CreatorRepository; userId: string }>;

async function requireCreator(message: string): Promise<CreatorContext> {
  applyPrivateNoStoreResponse();
  const principal = await getVerifiedPrincipal();
  if (!principal) throw new PublicAppError("UNAUTHENTICATED", message);
  assertRateLimit(
    await consumeRateLimit("creator-write", principal.userId),
    "Please wait a moment before making more changes.",
  );
  const client: SupabaseClient<Database> = createRequestSupabaseClient();
  return { repo: new CreatorRepository(client), userId: principal.userId };
}

/** Re-read after a successful command so the caller receives the committed snapshot. */
async function snapshotAfter(repo: CreatorRepository): Promise<CreatorWorkspaceSnapshot> {
  return repo.findWorkspaceSnapshot();
}

export async function ensureCreatorWorkspace(
  name: string,
  requestId: string,
): Promise<CreatorWorkspaceSnapshot> {
  const { repo } = await requireCreator("Sign in to create a creator workspace.");
  mutationGuard(repo, await repo.ensureWorkspace(name, requestId));
  return snapshotAfter(repo);
}

export async function createCommunity(
  input: CreateCommunityInput,
  requestId: string,
): Promise<CreatorWorkspaceSnapshot> {
  const { repo } = await requireCreator("Sign in to create a community.");
  const workspace = await repo.findWorkspaceSnapshot();
  if (!workspace.workspace) {
    throw new PublicAppError("CONFLICT", "Create your creator workspace first.");
  }
  mutationGuard(
    repo,
    await repo.createCommunity(
      {
        workspaceId: workspace.workspace.id,
        name: input.name,
        tagline: input.tagline,
        description: input.description,
        privacy: input.privacy,
        joinPolicy: input.joinPolicy,
        accentHue: input.accentHue,
        languages: input.languages,
        categoryId: input.categoryId ?? null,
      },
      requestId,
    ),
  );
  return snapshotAfter(repo);
}

export async function updateCommunity(
  input: UpdateCommunityInput,
  requestId: string,
): Promise<CreatorWorkspaceSnapshot> {
  const { repo } = await requireCreator("Sign in to update your community.");
  mutationGuard(repo, await repo.updateCommunity(input, requestId));
  return snapshotAfter(repo);
}

/**
 * Save the community identity (tagline, description, privacy, join policy, accent, languages and the
 * primary category). Name and slug are intentionally not editable here.
 */
export async function updateCommunityIdentity(
  input: {
    communityId: string;
    tagline: string;
    description: string;
    privacy: "public" | "private";
    joinPolicy: "open" | "invite";
    accentHue: number;
    languages: string[];
    categoryId: string | null;
  },
  requestId: string,
): Promise<CreatorWorkspaceSnapshot> {
  const { repo } = await requireCreator("Sign in to update your community.");
  mutationGuard(
    repo,
    await repo.updateCommunity({ ...input } as UpdateCommunityInput, requestId),
  );
  return snapshotAfter(repo);
}

export async function setCommunityStatus(
  communityId: string,
  status: "draft" | "published" | "archived",
  requestId: string,
): Promise<CreatorWorkspaceSnapshot> {
  const { repo } = await requireCreator("Sign in to publish your community.");
  mutationGuard(repo, await repo.setCommunityStatus(communityId, status, requestId));
  return snapshotAfter(repo);
}

export async function createCourse(
  input: CreateCourseInput,
  requestId: string,
): Promise<CreatorWorkspaceSnapshot> {
  const { repo } = await requireCreator("Sign in to create a course.");
  mutationGuard(repo, await repo.createCourse(input, requestId));
  return snapshotAfter(repo);
}

export async function updateCourse(
  input: UpdateCourseInput,
  requestId: string,
): Promise<CreatorWorkspaceSnapshot> {
  const { repo } = await requireCreator("Sign in to update your course.");
  mutationGuard(repo, await repo.updateCourse(input, requestId));
  return snapshotAfter(repo);
}

export async function setCourseStatus(
  courseId: string,
  status: "draft" | "published" | "archived",
  requestId: string,
): Promise<CreatorWorkspaceSnapshot> {
  const { repo } = await requireCreator("Sign in to publish your course.");
  mutationGuard(repo, await repo.setCourseStatus(courseId, status, requestId));
  return snapshotAfter(repo);
}

export async function createModule(
  input: CreateModuleInput,
  requestId: string,
): Promise<CreatorWorkspaceSnapshot> {
  const { repo } = await requireCreator("Sign in to add a module.");
  mutationGuard(repo, await repo.createModule(input.courseId, input.title, requestId));
  return snapshotAfter(repo);
}

export async function updateModule(
  input: { moduleId: string; title: string },
  requestId: string,
): Promise<CreatorWorkspaceSnapshot> {
  const { repo } = await requireCreator("Sign in to update a module.");
  mutationGuard(repo, await repo.updateModule(input.moduleId, input.title, requestId));
  return snapshotAfter(repo);
}

export async function deleteModule(
  moduleId: string,
  requestId: string,
): Promise<CreatorWorkspaceSnapshot> {
  const { repo } = await requireCreator("Sign in to remove a module.");
  mutationGuard(repo, await repo.deleteModule(moduleId, requestId));
  return snapshotAfter(repo);
}

export async function createLesson(
  input: CreateLessonInput,
  requestId: string,
): Promise<CreatorWorkspaceSnapshot> {
  const { repo } = await requireCreator("Sign in to add a lesson.");
  mutationGuard(repo, await repo.createLesson(input, toJson(input.body), requestId));
  return snapshotAfter(repo);
}

export async function updateLesson(
  input: UpdateLessonInput,
  requestId: string,
): Promise<CreatorWorkspaceSnapshot> {
  const { repo } = await requireCreator("Sign in to update a lesson.");
  mutationGuard(repo, await repo.updateLesson(input, toJson(input.body), requestId));
  return snapshotAfter(repo);
}

export async function deleteLesson(
  lessonId: string,
  requestId: string,
): Promise<CreatorWorkspaceSnapshot> {
  const { repo } = await requireCreator("Sign in to remove a lesson.");
  mutationGuard(repo, await repo.deleteLesson(lessonId, requestId));
  return snapshotAfter(repo);
}

export async function setCourseOutcomes(
  input: { courseId: string; outcomes: string[] },
  requestId: string,
): Promise<CreatorWorkspaceSnapshot> {
  const { repo } = await requireCreator("Sign in to update course outcomes.");
  mutationGuard(repo, await repo.setOutcomes(input.courseId, input.outcomes, requestId));
  return snapshotAfter(repo);
}

export async function addLessonResource(
  input: AddResourceInput,
  requestId: string,
): Promise<CreatorWorkspaceSnapshot> {
  const { repo } = await requireCreator("Sign in to add a resource.");
  mutationGuard(repo, await repo.addResource(input, requestId));
  return snapshotAfter(repo);
}

export async function deleteLessonResource(
  resourceId: string,
  requestId: string,
): Promise<CreatorWorkspaceSnapshot> {
  const { repo } = await requireCreator("Sign in to remove a resource.");
  mutationGuard(repo, await repo.deleteResource(resourceId, requestId));
  return snapshotAfter(repo);
}

/* ------------------------------------------------------------------ community posts */

/** Read a community's posts. Row visibility is enforced by RLS in the database. */
export async function getCommunityPosts(communityId: string): Promise<CreatorPosts> {
  applyPrivateNoStoreResponse();
  const principal = await getVerifiedPrincipal();
  if (!principal) throw new PublicAppError("UNAUTHENTICATED", "Sign in to view posts.");
  const repo = new CreatorRepository(createRequestSupabaseClient());
  return repo.listCommunityPosts(communityId, principal.userId);
}

export async function createPost(input: CreatePostInput, requestId: string): Promise<CreatorPosts> {
  assertOwnPostImage(input.imageUrl);
  const { repo, userId } = await requireCreator("Sign in to post in your community.");
  mutationGuard(repo, await repo.createPost(input, requestId));
  return repo.listCommunityPosts(input.communityId, userId);
}

export async function updatePost(input: UpdatePostInput, requestId: string): Promise<CreatorPosts> {
  assertOwnPostImage(input.imageUrl);
  const { repo, userId } = await requireCreator("Sign in to edit your post.");
  mutationGuard(repo, await repo.updatePost(input, requestId));
  return repo.listCommunityPosts(input.communityId, userId);
}

export async function deletePost(input: DeletePostInput, requestId: string): Promise<CreatorPosts> {
  const { repo, userId } = await requireCreator("Sign in to remove a post.");
  mutationGuard(repo, await repo.deletePost(input.postId, requestId));
  return repo.listCommunityPosts(input.communityId, userId);
}

export async function createPostComment(
  input: CreatePostCommentInput,
  requestId: string,
): Promise<CreatorPosts> {
  const { repo, userId } = await requireCreator("Sign in to comment.");
  mutationGuard(repo, await repo.createComment(input.postId, input.body, requestId));
  return repo.listCommunityPosts(input.communityId, userId);
}

export async function updatePostComment(
  input: UpdatePostCommentInput,
  requestId: string,
): Promise<CreatorPosts> {
  const { repo, userId } = await requireCreator("Sign in to edit your comment.");
  mutationGuard(repo, await repo.updateComment(input.commentId, input.body, requestId));
  return repo.listCommunityPosts(input.communityId, userId);
}

export async function deletePostComment(
  input: DeletePostCommentInput,
  requestId: string,
): Promise<CreatorPosts> {
  const { repo, userId } = await requireCreator("Sign in to remove a comment.");
  mutationGuard(repo, await repo.deleteComment(input.commentId, requestId));
  return repo.listCommunityPosts(input.communityId, userId);
}

/**
 * Store one image for a community post and return its public URL.
 *
 * Authorization happens before any byte is stored: the caller must be able to post in the target
 * community (checked by the database), and uploads are rate-limited per account. The composer then
 * submits the returned URL with the create/update command.
 */
export async function uploadCommunityBrandingImage(
  input: UploadCommunityBrandingInput,
): Promise<Readonly<{ url: string }>> {
  applyPrivateNoStoreResponse();
  const principal = await getVerifiedPrincipal();
  if (!principal) throw new PublicAppError("UNAUTHENTICATED", "Sign in to upload an image.");
  await assertUploadRateLimit(principal.userId);

  // Community branding is a workspace-managed asset, so the caller must manage the community that
  // will render it, not merely be a member of it.
  const client = createRequestSupabaseClient();
  const { data: managed, error } = await client.rpc("is_community_manager", {
    p_community_id: input.communityId,
  });
  if (error) throw error;
  if (managed !== true) {
    throw new PublicAppError("FORBIDDEN", "You cannot change this community's images.");
  }

  const uploaded = await uploadImage({
    userId: principal.userId,
    kind: "post",
    contentType: input.contentType,
    dataBase64: input.dataBase64,
  });
  return { url: uploaded.url };
}

export async function uploadCommunityPostImage(
  input: UploadPostImageInput,
): Promise<Readonly<{ url: string }>> {
  applyPrivateNoStoreResponse();
  const principal = await getVerifiedPrincipal();
  if (!principal) throw new PublicAppError("UNAUTHENTICATED", "Sign in to add an image.");
  await assertUploadRateLimit(principal.userId);

  const client = createRequestSupabaseClient();
  const { data: allowed, error } = await client.rpc("can_post_in_community", {
    p_community_id: input.communityId,
  });
  if (error) throw error;
  if (allowed !== true) {
    throw new PublicAppError("FORBIDDEN", "You cannot add an image to this community.");
  }

  const uploaded = await uploadImage({
    userId: principal.userId,
    kind: "post",
    contentType: input.contentType,
    dataBase64: input.dataBase64,
  });
  return { url: uploaded.url };
}
