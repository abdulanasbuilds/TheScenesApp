import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { nonThrowingTypedPassthrough } from "../shared/contracts";
import { withSafeHandler } from "../shared/safe-handler";
import {
  addResourceSchema,
  createCommunitySchema,
  createCourseSchema,
  createLessonSchema,
  createModuleSchema,
  createPostCommentSchema,
  createPostSchema,
  creatorWorkspaceSchema,
  deleteItemSchema,
  deletePostCommentSchema,
  deletePostSchema,
  outcomesSchema,
  publicationSchema,
  updateCommunitySchema,
  updateCourseSchema,
  updateLessonSchema,
  updateModuleSchema,
  updatePostCommentSchema,
  updatePostSchema,
  uploadCommunityBrandingSchema,
  uploadPostImageSchema,
} from "./contracts";

const noInputSchema = z.object({});

const communityMembersQuerySchema = z.object({ communityId: z.string().uuid() });

export const getCreatorCommunityMembers = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(communityMembersQuerySchema, async ({ data }) => {
      const { getCommunityMembers } = await import("../../server/services/creator.service.server");
      return getCommunityMembers(data.communityId);
    }),
  );

export const getCreatorWorkspace = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(noInputSchema, async () => {
      const { getCreatorWorkspace: read } =
        await import("../../server/services/creator.service.server");
      return read();
    }),
  );

export const ensureCreatorWorkspace = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(creatorWorkspaceSchema, async ({ data, requestId }) => {
      const { ensureCreatorWorkspace: ensure } =
        await import("../../server/services/creator.service.server");
      return ensure(data.name, requestId);
    }),
  );

export const createCreatorCommunity = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(createCommunitySchema, async ({ data, requestId }) => {
      const { createCommunity } = await import("../../server/services/creator.service.server");
      return createCommunity(data, requestId);
    }),
  );

export const updateCreatorCommunity = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(updateCommunitySchema, async ({ data, requestId }) => {
      const { updateCommunity } = await import("../../server/services/creator.service.server");
      return updateCommunity(data, requestId);
    }),
  );

export const setCreatorCommunityStatus = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(publicationSchema, async ({ data, requestId }) => {
      const { setCommunityStatus } = await import("../../server/services/creator.service.server");
      return setCommunityStatus(data.id, data.status, requestId);
    }),
  );

export const createCreatorCourse = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(createCourseSchema, async ({ data, requestId }) => {
      const { createCourse } = await import("../../server/services/creator.service.server");
      return createCourse(data, requestId);
    }),
  );

export const updateCreatorCourse = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(updateCourseSchema, async ({ data, requestId }) => {
      const { updateCourse } = await import("../../server/services/creator.service.server");
      return updateCourse(data, requestId);
    }),
  );

export const setCreatorCourseStatus = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(publicationSchema, async ({ data, requestId }) => {
      const { setCourseStatus } = await import("../../server/services/creator.service.server");
      return setCourseStatus(data.id, data.status, requestId);
    }),
  );

export const createCreatorModule = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(createModuleSchema, async ({ data, requestId }) => {
      const { createModule } = await import("../../server/services/creator.service.server");
      return createModule(data, requestId);
    }),
  );

export const updateCreatorModule = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(updateModuleSchema, async ({ data, requestId }) => {
      const { updateModule } = await import("../../server/services/creator.service.server");
      return updateModule(data, requestId);
    }),
  );

export const deleteCreatorModule = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(deleteItemSchema, async ({ data, requestId }) => {
      const { deleteModule } = await import("../../server/services/creator.service.server");
      return deleteModule(data.id, requestId);
    }),
  );

export const createCreatorLesson = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(createLessonSchema, async ({ data, requestId }) => {
      const { createLesson } = await import("../../server/services/creator.service.server");
      return createLesson(data, requestId);
    }),
  );

export const updateCreatorLesson = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(updateLessonSchema, async ({ data, requestId }) => {
      const { updateLesson } = await import("../../server/services/creator.service.server");
      return updateLesson(data, requestId);
    }),
  );

export const deleteCreatorLesson = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(deleteItemSchema, async ({ data, requestId }) => {
      const { deleteLesson } = await import("../../server/services/creator.service.server");
      return deleteLesson(data.id, requestId);
    }),
  );

export const setCreatorCourseOutcomes = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(outcomesSchema, async ({ data, requestId }) => {
      const { setCourseOutcomes } = await import("../../server/services/creator.service.server");
      return setCourseOutcomes(data, requestId);
    }),
  );

export const addCreatorLessonResource = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(addResourceSchema, async ({ data, requestId }) => {
      const { addLessonResource } = await import("../../server/services/creator.service.server");
      return addLessonResource(data, requestId);
    }),
  );

export const deleteCreatorLessonResource = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(deleteItemSchema, async ({ data, requestId }) => {
      const { deleteLessonResource } = await import("../../server/services/creator.service.server");
      return deleteLessonResource(data.id, requestId);
    }),
  );

/* ------------------------------------------------------------------ community posts */

export const getCreatorCommunityPosts = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(communityMembersQuerySchema, async ({ data }) => {
      const { getCommunityPosts } = await import("../../server/services/creator.service.server");
      return getCommunityPosts(data.communityId);
    }),
  );

export const createCreatorCommunityPost = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(createPostSchema, async ({ data, requestId }) => {
      const { createPost } = await import("../../server/services/creator.service.server");
      return createPost(data, requestId);
    }),
  );

/** Store one post image and return its public URL for the composer to submit with the post. */
export const uploadCommunityPostImage = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(uploadPostImageSchema, async ({ data }) => {
      const { uploadCommunityPostImage: upload } =
        await import("../../server/services/creator.service.server");
      return upload(data);
    }),
  );

/** Store one community branding image and return its public URL. */
export const uploadCommunityBrandingImage = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(uploadCommunityBrandingSchema, async ({ data }) => {
      const { uploadCommunityBrandingImage: upload } =
        await import("../../server/services/creator.service.server");
      return upload(data);
    }),
  );

export const updateCreatorCommunityPost = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(updatePostSchema, async ({ data, requestId }) => {
      const { updatePost } = await import("../../server/services/creator.service.server");
      return updatePost(data, requestId);
    }),
  );

export const deleteCreatorCommunityPost = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(deletePostSchema, async ({ data, requestId }) => {
      const { deletePost } = await import("../../server/services/creator.service.server");
      return deletePost(data, requestId);
    }),
  );

export const createCreatorPostComment = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(createPostCommentSchema, async ({ data, requestId }) => {
      const { createPostComment } = await import("../../server/services/creator.service.server");
      return createPostComment(data, requestId);
    }),
  );

export const updateCreatorPostComment = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(updatePostCommentSchema, async ({ data, requestId }) => {
      const { updatePostComment } = await import("../../server/services/creator.service.server");
      return updatePostComment(data, requestId);
    }),
  );

export const deleteCreatorPostComment = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(deletePostCommentSchema, async ({ data, requestId }) => {
      const { deletePostComment } = await import("../../server/services/creator.service.server");
      return deletePostComment(data, requestId);
    }),
  );
