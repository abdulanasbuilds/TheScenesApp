import "@tanstack/react-start/server-only";
import { getRequestUrl } from "@tanstack/react-start/server";
import type {
  AccountDataExport,
  AccountEmailChangeRequested,
  AccountPasswordChanged,
  AccountSessionSummary,
} from "../../features/auth/contracts";
import { buildEmailConfirmationRedirect } from "../../features/auth/redirects";
import { PublicAppError } from "../../features/shared/safe-handler";
import { applyPrivateNoStoreResponse } from "../http/errors.server";
import { readRuntimeEnv } from "../runtime-env.server";
import { assertRateLimit, consumeRateLimit } from "../security/rate-limit.server";
import { getVerifiedPrincipal } from "../supabase/auth.server";
import { createRequestSupabaseClient } from "../supabase/server-client.server";

/**
 * Account self-service.
 *
 * Every operation re-derives the caller from the request session. No user id is accepted from the
 * browser, so one member can never act on, read or export another member's account. Password and
 * email changes are delegated to Supabase Auth; this service never sees or stores a password.
 */

function isProductionLike(mode: string): boolean {
  return mode === "supabase-staging" || mode === "supabase-production";
}

async function requirePrincipal() {
  const principal = await getVerifiedPrincipal();
  if (!principal) throw new PublicAppError("UNAUTHENTICATED", "Please sign in again.");
  return principal;
}

export async function changeOwnPassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<AccountPasswordChanged> {
  applyPrivateNoStoreResponse();
  const principal = await requirePrincipal();
  assertRateLimit(
    await consumeRateLimit("account-write", principal.userId),
    "Please wait before trying another password change.",
  );
  const client = createRequestSupabaseClient();

  // Re-verify the current password instead of trusting the session alone. This prevents a borrowed
  // session from silently replacing the credential.
  const verification = await client.auth.signInWithPassword({
    email: principal.email,
    password: input.currentPassword,
  });
  if (verification.error || !verification.data.user) {
    throw new PublicAppError("UNAUTHENTICATED", "Your current password is not correct.");
  }

  const update = await client.auth.updateUser({ password: input.newPassword });
  if (update.error) {
    throw new PublicAppError("UNAVAILABLE", "The password could not be changed. Please try again.");
  }

  // Refresh tokens for other devices are revoked. This browser keeps its verified session.
  const revocation = await client.auth.signOut({ scope: "others" });
  return { changed: true, sessionRevocation: revocation.error ? "unconfirmed" : "confirmed" };
}

export async function requestOwnEmailChange(input: {
  email: string;
}): Promise<AccountEmailChangeRequested> {
  applyPrivateNoStoreResponse();
  const principal = await requirePrincipal();
  assertRateLimit(
    await consumeRateLimit("account-write", principal.userId),
    "Please wait before requesting another email change.",
  );
  const runtime = readRuntimeEnv();
  const client = createRequestSupabaseClient();
  const redirectTo = isProductionLike(runtime.APP_RUNTIME ?? "")
    ? buildEmailConfirmationRedirect(getRequestUrl(), runtime.APP_ORIGIN, "/settings")
    : undefined;

  const result = await client.auth.updateUser(
    { email: input.email },
    redirectTo ? { emailRedirectTo: redirectTo } : undefined,
  );
  if (result.error) {
    if (
      result.error.code === "email_exists" ||
      result.error.code === "user_already_exists" ||
      result.error.status === 422
    ) {
      throw new PublicAppError("CONFLICT", "That email address cannot be used for this account.");
    }
    throw new PublicAppError(
      "UNAVAILABLE",
      "The email change could not be started. Please try again.",
    );
  }
  return { changed: true, confirmationRequired: true, pendingEmail: input.email };
}

export async function signOutAllSessions(): Promise<{ signedOut: true }> {
  applyPrivateNoStoreResponse();
  await requirePrincipal();
  const { error } = await createRequestSupabaseClient().auth.signOut({ scope: "global" });
  if (error) throw new PublicAppError("UNAVAILABLE", "Sign out could not be completed.");
  return { signedOut: true };
}

export async function getOwnSessionSummary(): Promise<AccountSessionSummary | null> {
  applyPrivateNoStoreResponse();
  const principal = await getVerifiedPrincipal();
  if (!principal) return null;
  const { data, error } = await createRequestSupabaseClient().auth.getUser();
  if (error || !data.user) {
    return { email: principal.email, joinedAt: null, lastSignInAt: null, provider: null };
  }
  const metadata = data.user.app_metadata as { provider?: unknown } | undefined;
  return {
    email: data.user.email ?? principal.email,
    joinedAt: data.user.created_at ?? null,
    lastSignInAt: data.user.last_sign_in_at ?? null,
    provider: typeof metadata?.provider === "string" ? metadata.provider : null,
  };
}

/**
 * Build a portable export of the caller's own records.
 *
 * Uses the request-scoped user client, so RLS is the final authority on which rows are visible. The
 * result contains only the signed-in member's profile, memberships, learning and notifications.
 */
export async function exportOwnAccountData(): Promise<AccountDataExport> {
  applyPrivateNoStoreResponse();
  const principal = await requirePrincipal();
  assertRateLimit(
    await consumeRateLimit("account-write", principal.userId),
    "Please wait before generating another export.",
  );
  const client = createRequestSupabaseClient();
  const userId = principal.userId;

  const [
    profileResult,
    membershipResult,
    enrolmentResult,
    notificationResult,
    preferenceResult,
    userResult,
  ] = await Promise.all([
    client
      .from("profiles")
      .select("display_name, handle, headline, bio, location, created_at, updated_at")
      .eq("id", userId)
      .maybeSingle(),
    client
      .from("community_memberships")
      .select("community_id, role, status, joined_at")
      .eq("user_id", userId),
    client
      .from("course_enrollments")
      .select("id, course_id, status, enrolled_at")
      .eq("user_id", userId),
    client
      .from("notifications")
      .select("title, body, type, created_at, read_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(500),
    client
      .from("notification_preferences")
      .select(
        "in_app_learning, in_app_community, in_app_product, email_learning, email_community, email_product, push_learning, push_community, push_product",
      )
      .eq("user_id", userId)
      .maybeSingle(),
    client.auth.getUser(),
  ]);

  if (profileResult.error)
    throw new PublicAppError("UNAVAILABLE", "The export could not be built.");
  if (membershipResult.error || enrolmentResult.error) {
    throw new PublicAppError("UNAVAILABLE", "The export could not be built.");
  }

  // Completions are owned through the caller's enrolments; lesson_completions has no user_id. RLS
  // still applies, so even a crafted enrolment id cannot surface another member's completion.
  const enrolmentIds = (enrolmentResult.data ?? []).map((row) => row.id);
  const completionResult = enrolmentIds.length
    ? await client
        .from("lesson_completions")
        .select("lesson_id, completed_at")
        .in("enrollment_id", enrolmentIds)
    : { data: [], error: null };
  if (completionResult.error) {
    throw new PublicAppError("UNAVAILABLE", "The export could not be built.");
  }

  const communityIds = [...new Set((membershipResult.data ?? []).map((row) => row.community_id))];
  const communityResult = communityIds.length
    ? await client.from("communities").select("id, name, slug").in("id", communityIds)
    : { data: [], error: null };
  const communityMap = new Map(
    (communityResult.data ?? []).map((row) => [row.id, row.name] as const),
  );
  const communitySlugMap = new Map(
    (communityResult.data ?? []).map((row) => [row.id, row.slug] as const),
  );

  const courseIds = [...new Set((enrolmentResult.data ?? []).map((row) => row.course_id))];
  const courseResult = courseIds.length
    ? await client.from("courses").select("id, title, slug").in("id", courseIds)
    : { data: [], error: null };
  const courseMap = new Map((courseResult.data ?? []).map((row) => [row.id, row.title] as const));
  const courseSlugMap = new Map(
    (courseResult.data ?? []).map((row) => [row.id, row.slug] as const),
  );

  const lessonIds = [...new Set((completionResult.data ?? []).map((row) => row.lesson_id))];
  const lessonResult = lessonIds.length
    ? await client.from("lessons").select("id, title").in("id", lessonIds)
    : { data: [], error: null };
  const lessonMap = new Map((lessonResult.data ?? []).map((row) => [row.id, row.title] as const));

  const user = userResult.data.user;
  const preferences = preferenceResult.data;

  return {
    generatedAt: new Date().toISOString(),
    account: {
      id: userId,
      email: principal.email,
      joinedAt: user?.created_at ?? null,
    },
    profile: profileResult.data
      ? {
          displayName: profileResult.data.display_name,
          handle: profileResult.data.handle,
          headline: profileResult.data.headline,
          bio: profileResult.data.bio,
          location: profileResult.data.location,
          createdAt: profileResult.data.created_at,
          updatedAt: profileResult.data.updated_at,
        }
      : null,
    memberships: (membershipResult.data ?? []).map((row) => ({
      communityId: row.community_id,
      communityName: communityMap.get(row.community_id) ?? "Unavailable community",
      communitySlug: communitySlugMap.get(row.community_id) ?? "",
      role: row.role,
      status: row.status,
      joinedAt: row.joined_at,
    })),
    enrolments: (enrolmentResult.data ?? []).map((row) => ({
      courseId: row.course_id,
      courseTitle: courseMap.get(row.course_id) ?? "Unavailable course",
      courseSlug: courseSlugMap.get(row.course_id) ?? "",
      status: row.status,
      enrolledAt: row.enrolled_at,
    })),
    lessonCompletions: (completionResult.data ?? []).map((row) => ({
      lessonId: row.lesson_id,
      lessonTitle: lessonMap.get(row.lesson_id) ?? "Unavailable lesson",
      completedAt: row.completed_at,
    })),
    notifications: (notificationResult.data ?? []).map((row) => ({
      title: row.title,
      body: row.body,
      type: row.type,
      createdAt: row.created_at,
      readAt: row.read_at,
    })),
    notificationPreferences: preferences
      ? {
          inAppLearning: preferences.in_app_learning,
          inAppCommunity: preferences.in_app_community,
          inAppProduct: preferences.in_app_product,
          emailLearning: preferences.email_learning,
          emailCommunity: preferences.email_community,
          emailProduct: preferences.email_product,
          pushLearning: preferences.push_learning,
          pushCommunity: preferences.push_community,
          pushProduct: preferences.push_product,
        }
      : null,
  };
}
