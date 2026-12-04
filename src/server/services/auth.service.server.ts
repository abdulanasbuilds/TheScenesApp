import "@tanstack/react-start/server-only";
import { getRequestUrl } from "@tanstack/react-start/server";
import { PublicAppError } from "../../features/shared/safe-handler";
import type { z } from "zod";
import { buildEmailConfirmationRedirect } from "../../features/auth/redirects";
import type {
  signInSchema,
  signUpSchema,
  updateProfileSchema,
  uploadProfileImageSchema,
} from "../../features/auth/schemas";
import { getServerEnv } from "../env.server";
import { applyPrivateNoStoreResponse } from "../http/errors.server";
import { readRuntimeEnv } from "../runtime-env.server";
import { ProfileRepository } from "../repositories/profile.repository.server";
import { assertRateLimit, consumeRateLimit } from "../security/rate-limit.server";
import { getVerifiedPrincipal } from "../supabase/auth.server";
import { createRequestSupabaseClient } from "../supabase/server-client.server";
import { assertUploadRateLimit, removeOwnedMedia, uploadImage } from "./media.service.server";

type SignUpInput = z.infer<typeof signUpSchema>;
type SignInInput = z.infer<typeof signInSchema>;
type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
type UploadProfileImageInput = z.infer<typeof uploadProfileImageSchema>;

export async function signUp(input: SignUpInput) {
  applyPrivateNoStoreResponse();
  assertRateLimit(
    await consumeRateLimit("signup", input.email),
    "Please wait before trying again.",
  );
  const env = getServerEnv();
  const runtime = readRuntimeEnv();
  const client = createRequestSupabaseClient();
  const { data, error } = await client.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      data: { handle: input.handle, display_name: input.displayName },
      ...(env.dataMode === "supabase-staging" || env.dataMode === "supabase-production"
        ? { emailRedirectTo: buildEmailConfirmationRedirect(getRequestUrl(), runtime.APP_ORIGIN) }
        : {}),
    },
  });
  if (error || !data.user) {
    throw new PublicAppError(
      "CONFLICT",
      "We could not create that account. Check your details or sign in.",
    );
  }
  const profile = await new ProfileRepository(client).findPublicProfile(data.user.id);
  if (data.session === null) {
    if ((data.user.identities?.length ?? 0) > 0 && !profile) {
      throw new Error("Profile bootstrap failed.");
    }
    return { changed: true as const, profile: null, confirmationRequired: true as const };
  }
  if (!profile) throw new Error("Profile bootstrap failed.");
  return { changed: true as const, profile, confirmationRequired: false as const };
}

export async function signIn(input: SignInInput) {
  applyPrivateNoStoreResponse();
  assertRateLimit(await consumeRateLimit("login", input.email), "Please wait before trying again.");
  const client = createRequestSupabaseClient();
  const { data, error } = await client.auth.signInWithPassword(input);
  if (error || !data.user) {
    if (error?.code === "email_not_confirmed") {
      throw new PublicAppError(
        "UNAUTHENTICATED",
        "Confirm your email address before signing in. Open the confirmation link we sent you.",
      );
    }
    throw new PublicAppError("UNAUTHENTICATED", "The email or password is incorrect.");
  }
  const profile = await new ProfileRepository(client).findPublicProfile(data.user.id);
  if (!profile) throw new Error("Authenticated account has no profile.");
  return { changed: true as const, profile };
}

export async function signOut() {
  applyPrivateNoStoreResponse();
  const { error } = await createRequestSupabaseClient().auth.signOut({ scope: "local" });
  if (error) throw new Error("Local sign out failed.");
  return { changed: true as const, signedOut: true as const };
}

export async function updateProfile(input: UpdateProfileInput) {
  applyPrivateNoStoreResponse();
  const principal = await getVerifiedPrincipal();
  if (!principal) throw new PublicAppError("UNAUTHENTICATED", "Please sign in again.");
  assertRateLimit(
    await consumeRateLimit("account-write", principal.userId),
    "Please wait a moment before saving more changes.",
  );
  const client = createRequestSupabaseClient();
  try {
    const profile = await new ProfileRepository(client).updateOwnProfile(principal.userId, input);
    return { changed: true as const, profile };
  } catch {
    throw new PublicAppError("CONFLICT", "We could not save that profile update.");
  }
}

/**
 * Replace the caller's avatar or cover image.
 *
 * The image is written to object storage under the caller's own folder and the profile row is then
 * updated with the public URL. If the database write fails the freshly written object is removed, so
 * a failed upload never leaves a stray file. The previous image, when it was also ours, is removed
 * after the row is updated.
 */
export async function uploadProfileImage(input: UploadProfileImageInput) {
  applyPrivateNoStoreResponse();
  const principal = await getVerifiedPrincipal();
  if (!principal) throw new PublicAppError("UNAUTHENTICATED", "Please sign in again.");
  await assertUploadRateLimit(principal.userId);

  const client = createRequestSupabaseClient();
  const repo = new ProfileRepository(client);
  const existing = await repo.findPublicProfile(principal.userId);
  if (!existing) throw new PublicAppError("UNAUTHENTICATED", "Please sign in again.");

  const uploaded = await uploadImage({
    userId: principal.userId,
    kind: input.kind,
    contentType: input.contentType,
    dataBase64: input.dataBase64,
  });

  const column = input.kind === "avatar" ? "avatar_url" : "cover_url";
  const profile = await repo
    .updateOwnImage(principal.userId, column, uploaded.url)
    .catch(async () => {
      await removeOwnedMedia(principal.userId, uploaded.url);
      throw new PublicAppError("CONFLICT", "We could not save that image. Please try again.");
    });

  const previous = input.kind === "avatar" ? existing.avatarUrl : existing.coverUrl;
  if (previous && previous !== uploaded.url) {
    await removeOwnedMedia(principal.userId, previous);
  }
  return { changed: true as const, profile };
}
