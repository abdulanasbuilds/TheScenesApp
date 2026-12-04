import "@tanstack/react-start/server-only";
import { PublicAppError } from "../../features/shared/safe-handler";
import { readRuntimeEnv } from "../runtime-env.server";

/**
 * Cloudflare R2 media storage.
 *
 * Objects are written through the Worker's R2 binding rather than an S3 key pair, so no storage
 * credential ever exists in the application environment. The binding is only present on the deployed
 * Worker (Nitro's `cloudflare-module` preset assigns `globalThis.__env__` on every request); locally
 * the adapter reports "not configured" instead of pretending an upload succeeded.
 *
 * Public reads are served from the bucket's custom domain (`R2_PUBLIC_BASE_URL`), so the app never
 * proxies media bytes through the Worker. Only public-facing media belongs in this bucket.
 */

const DEFAULT_PUBLIC_BASE_URL = "https://media.thescenes.app";

type R2PutOptions = Readonly<{
  httpMetadata?: Readonly<{ contentType?: string; cacheControl?: string }>;
}>;

type R2ObjectBody = Readonly<{
  body: ReadableStream;
  httpMetadata?: Readonly<{ contentType?: string }>;
}>;

export type MediaBucket = Readonly<{
  put(key: string, value: Uint8Array, options?: R2PutOptions): Promise<unknown>;
  get(key: string): Promise<R2ObjectBody | null>;
  delete(key: string): Promise<void>;
}>;

function readBinding(): MediaBucket | null {
  const env = (globalThis as { __env__?: Record<string, unknown> }).__env__;
  const candidate = env?.MEDIA as MediaBucket | undefined;
  if (candidate && typeof candidate.put === "function" && typeof candidate.get === "function") {
    return candidate;
  }
  return null;
}

/** True when the R2 binding is present (i.e. the deployed Worker, not local dev). */
export function isMediaStorageConfigured(): boolean {
  return readBinding() !== null;
}

/** Public base URL for uploaded objects, without a trailing slash. */
export function mediaPublicBaseUrl(): string {
  const configured = readRuntimeEnv().R2_PUBLIC_BASE_URL?.trim();
  const base = configured && configured.length > 0 ? configured : DEFAULT_PUBLIC_BASE_URL;
  return base.replace(/\/+$/, "");
}

/** Absolute public URL for an object key. */
export function mediaPublicUrl(key: string): string {
  return `${mediaPublicBaseUrl()}/${key.replace(/^\/+/, "")}`;
}

/** Write an object. Throws UNAVAILABLE when the binding is absent so callers never fake success. */
export async function putMediaObject(
  key: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<void> {
  const bucket = readBinding();
  if (!bucket) {
    throw new PublicAppError(
      "UNAVAILABLE",
      "Image storage is not available in this environment yet.",
    );
  }
  await bucket.put(key, bytes, {
    httpMetadata: { contentType, cacheControl: "public, max-age=31536000, immutable" },
  });
}

/** Best-effort delete used when a previous image is replaced. Never throws. */
export async function deleteMediaObject(key: string): Promise<void> {
  const bucket = readBinding();
  if (!bucket) return;
  await bucket.delete(key).catch(() => undefined);
}

/**
 * Whether a URL points at this deployment's media origin. Used to reject arbitrary external URLs
 * before they are persisted on a profile or post.
 */
export function isOwnMediaUrl(value: string): boolean {
  const base = mediaPublicBaseUrl();
  return value === base || value.startsWith(`${base}/`);
}
