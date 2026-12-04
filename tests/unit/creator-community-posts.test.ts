import { describe, expect, test } from "bun:test";
import {
  createPostCommentSchema,
  createPostSchema,
  deletePostSchema,
  updatePostCommentSchema,
  updatePostSchema,
  uploadPostImageSchema,
} from "../../src/features/creator/contracts";

const communityId = "3f1c2f4a-1111-4a2b-8c3d-4e5f60718293";
const postId = "9a2b3c4d-2222-4e5f-8a9b-0c1d2e3f4051";
const commentId = "1b2c3d4e-3333-4f60-9a8b-1c2d3e4f5062";

describe("community post contract", () => {
  test("accepts a post with a title", () => {
    const parsed = createPostSchema.safeParse({
      communityId,
      title: "Week one is live",
      body: "Here is what we cover.",
    });
    expect(parsed.success).toBe(true);
  });

  test("accepts a post without a title", () => {
    const parsed = createPostSchema.safeParse({ communityId, body: "A quick update." });
    expect(parsed.success).toBe(true);
  });

  test("rejects an empty body", () => {
    expect(createPostSchema.safeParse({ communityId, body: "   " }).success).toBe(false);
  });

  test("rejects a body over 8000 characters", () => {
    expect(createPostSchema.safeParse({ communityId, body: "a".repeat(8_001) }).success).toBe(
      false,
    );
  });

  test("rejects a title over 180 characters", () => {
    expect(
      createPostSchema.safeParse({ communityId, title: "a".repeat(181), body: "ok" }).success,
    ).toBe(false);
  });

  test("rejects a non-uuid community", () => {
    expect(createPostSchema.safeParse({ communityId: "community-1", body: "ok" }).success).toBe(
      false,
    );
  });

  test("accepts an optional own-media image URL", () => {
    const parsed = createPostSchema.safeParse({
      communityId,
      body: "With a picture.",
      imageUrl: "https://media.thescenes.app/user/posts/1.png",
    });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.imageUrl).toContain("/user/posts/1.png");
  });

  test("accepts a null image to clear it", () => {
    expect(
      createPostSchema.safeParse({ communityId, body: "No image.", imageUrl: null }).success,
    ).toBe(true);
  });

  test("rejects a malformed image URL", () => {
    expect(
      createPostSchema.safeParse({ communityId, body: "Bad image.", imageUrl: "not-a-url" })
        .success,
    ).toBe(false);
  });

  test("update accepts an image URL and null", () => {
    expect(
      updatePostSchema.safeParse({
        communityId,
        postId,
        body: "Edited",
        imageUrl: "https://media.thescenes.app/user/posts/2.webp",
      }).success,
    ).toBe(true);
    expect(
      updatePostSchema.safeParse({ communityId, postId, body: "Edited", imageUrl: null }).success,
    ).toBe(true);
  });

  test("update requires a uuid post id", () => {
    expect(updatePostSchema.safeParse({ communityId, postId, body: "Edited" }).success).toBe(true);
    expect(
      updatePostSchema.safeParse({ communityId, postId: "post-1", body: "Edited" }).success,
    ).toBe(false);
  });

  test("delete requires a uuid post id", () => {
    expect(deletePostSchema.safeParse({ communityId, postId }).success).toBe(true);
    expect(deletePostSchema.safeParse({ communityId, postId: "nope" }).success).toBe(false);
  });
});

describe("community comment contract", () => {
  test("accepts a comment", () => {
    expect(createPostCommentSchema.safeParse({ communityId, postId, body: "Nice" }).success).toBe(
      true,
    );
  });

  test("rejects an empty comment", () => {
    expect(createPostCommentSchema.safeParse({ communityId, postId, body: "  " }).success).toBe(
      false,
    );
  });

  test("rejects a comment over 2000 characters", () => {
    expect(
      createPostCommentSchema.safeParse({
        communityId,
        postId,
        body: "a".repeat(2_001),
      }).success,
    ).toBe(false);
  });

  test("update requires a uuid comment id", () => {
    expect(
      updatePostCommentSchema.safeParse({ communityId, commentId, body: "Edited" }).success,
    ).toBe(true);
    expect(
      updatePostCommentSchema.safeParse({ communityId, commentId: "comment-1", body: "Edited" })
        .success,
    ).toBe(false);
  });
});

describe("community post image upload contract", () => {
  test("accepts a supported image type", () => {
    expect(
      uploadPostImageSchema.safeParse({
        communityId,
        contentType: "image/png",
        dataBase64: "aGVsbG8=",
      }).success,
    ).toBe(true);
  });

  test("rejects an unsupported image type", () => {
    expect(
      uploadPostImageSchema.safeParse({
        communityId,
        contentType: "image/gif",
        dataBase64: "aGVsbG8=",
      }).success,
    ).toBe(false);
  });

  test("rejects an empty payload", () => {
    expect(
      uploadPostImageSchema.safeParse({
        communityId,
        contentType: "image/jpeg",
        dataBase64: "",
      }).success,
    ).toBe(false);
  });

  test("rejects an oversized payload", () => {
    expect(
      uploadPostImageSchema.safeParse({
        communityId,
        contentType: "image/webp",
        dataBase64: "a".repeat(8_000_001),
      }).success,
    ).toBe(false);
  });

  test("rejects a non-uuid community", () => {
    expect(
      uploadPostImageSchema.safeParse({
        communityId: "community-1",
        contentType: "image/png",
        dataBase64: "aGVsbG8=",
      }).success,
    ).toBe(false);
  });
});
