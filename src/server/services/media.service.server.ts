import "@tanstack/react-start/server-only";
import { PublicAppError } from "../../features/shared/safe-handler";
import { assertRateLimit, consumeRateLimit } from "../security/rate-limit.server";
import { deleteMediaObject, mediaPublicUrl, putMediaObject } from "../storage/r2.server";

/**
 * Media upload service.
 *
 * Validates and decodes an image, writes it to Cloudflare R2 under the caller's own folder, and
 * returns the public URL. The caller-bound server functions own authorization, rate limiting and the
 * database write; this module only moves bytes.
 */

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const IMAGE_EXTENSIONS: Readonly<Record<string, string>> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export type MediaKind = "avatar" | "cover" | "post";

function extensionFor(contentType: string): string {
  const extension = IMAGE_EXTENSIONS[contentType];
  if (!extension) {
    throw new PublicAppError("VALIDATION", "Use a PNG, JPEG or WebP image.");
  }
  return extension;
}

function base64ToBytes(value: string): Uint8Array {
  const normalized = value.replace(/^data:[^;]+;base64,/, "").replace(/\s+/g, "");
  if (normalized.length === 0) {
    throw new PublicAppError("VALIDATION", "The selected image is empty.");
  }
  let binary: string;
  if (typeof atob === "function") {
    binary = atob(normalized);
  } else {
    binary = Buffer.from(normalized, "base64").toString("binary");
  }
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function buildKey(userId: string, kind: MediaKind, extension: string): string {
  const random = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  const stamp = `${Date.now()}-${random}`;
  if (kind === "post") return `${userId}/posts/${stamp}.${extension}`;
  return `${userId}/${kind}-${stamp}.${extension}`;
}

export type UploadedImage = Readonly<{ key: string; url: string; bytes: number }>;

/** Rate-limit helper shared by the profile and post upload entry points. */
export async function assertUploadRateLimit(userId: string): Promise<void> {
  assertRateLimit(
    await consumeRateLimit("media-upload", userId),
    "Please wait a moment before uploading again.",
  );
}

/** Decode, validate and store one image under the caller's folder. */
export async function uploadImage(
  input: Readonly<{
    userId: string;
    kind: MediaKind;
    contentType: string;
    dataBase64: string;
  }>,
): Promise<UploadedImage> {
  const extension = extensionFor(input.contentType);
  const bytes = base64ToBytes(input.dataBase64);
  if (bytes.byteLength === 0) {
    throw new PublicAppError("VALIDATION", "The selected image is empty.");
  }
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new PublicAppError(
      "VALIDATION",
      "Keep images under 5 MB. Try a smaller image or lower resolution.",
    );
  }

  const key = buildKey(input.userId, input.kind, extension);
  await putMediaObject(key, bytes, input.contentType);
  return { key, url: mediaPublicUrl(key), bytes: bytes.byteLength };
}

/**
 * Remove a previously stored object, but only if it lives in the caller's own media folder. Used
 * when an avatar or cover is replaced. External URLs are never deleted.
 */
export async function removeOwnedMedia(
  userId: string,
  url: string | null | undefined,
): Promise<void> {
  if (!url) return;
  const prefix = mediaPublicUrl(`${userId}/`);
  if (!url.startsWith(prefix)) return;
  const key = url.slice(mediaPublicUrl("").length).replace(/^\/+/, "");
  await deleteMediaObject(key);
}
