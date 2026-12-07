/**
 * Paths an authenticated visitor may be returned to after signing in.
 *
 * Only same-origin, in-app destinations are accepted. A caller-supplied `next` value is never used
 * directly: it must match an exact static path or one of the bounded dynamic patterns below. This
 * prevents an open redirect while still returning people to the page they asked for.
 */
const APPROVED_AUTH_NEXT_PATHS = [
  "/home",
  "/onboarding",
  "/settings",
  "/my-learning",
  "/notifications",
  "/marketplace",
  "/dashboard/creator",
  "/dashboard/community",
  "/dashboard/courses",
  "/dashboard/categories",
  "/dashboard/members",
  "/dashboard/events",
  "/dashboard/commerce",
  "/dashboard/referrals",
] as const;

/**
 * Dynamic in-app destinations. Each pattern is anchored, allows only lowercase slug characters and
 * hyphens, and caps the number of segments so a crafted value cannot smuggle a scheme, host or
 * query string.
 */
const APPROVED_AUTH_NEXT_PATTERNS = [
  /^\/communities\/[a-z0-9-]{1,120}$/,
  /^\/creators\/[a-z0-9_-]{1,120}$/,
  /^\/categories\/[a-z0-9-]{1,120}$/,
  /^\/c\/[a-z0-9-]{1,120}$/,
  /^\/c\/[a-z0-9-]{1,120}\/(classroom|calendar|members|leaderboard)$/,
  /^\/c\/[a-z0-9-]{1,120}\/classroom\/[a-z0-9-]{1,120}$/,
  /^\/c\/[a-z0-9-]{1,120}\/classroom\/[a-z0-9-]{1,120}\/[a-z0-9-]{1,120}$/,
] as const;

const PUSH_OPENED_NOTIFICATION_NEXT =
  /^\/notifications\?pushOpened=[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type AuthNextPath = (typeof APPROVED_AUTH_NEXT_PATHS)[number] | string;

export function isApprovedAuthNextPath(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.length === 0 || value.length > 512) return false;
  if (!value.startsWith("/") || value.startsWith("//")) return false;
  if (value.includes("\\") || value.includes("#")) return false;
  if (PUSH_OPENED_NOTIFICATION_NEXT.test(value)) return true;
  if (value.includes("?")) return false;
  if ((APPROVED_AUTH_NEXT_PATHS as readonly string[]).includes(value)) return true;
  return APPROVED_AUTH_NEXT_PATTERNS.some((pattern) => pattern.test(value));
}

export function normalizeAuthNext(value: unknown, fallback: AuthNextPath = "/home"): AuthNextPath {
  return isApprovedAuthNextPath(value) ? value : fallback;
}

/**
 * Resolve the only origins approved for account-email redirects.
 *
 * Local development is pinned to loopback port 5000. A hosted request must match the explicitly
 * configured HTTPS `APP_ORIGIN`; accepting an arbitrary request host would make a forged Host header
 * part of an account-email link. An unapproved origin fails closed.
 */
export function resolveApprovedAccountEmailOrigin(
  requestUrl: URL,
  configuredHostedOrigin?: unknown,
): string {
  if (
    requestUrl.protocol === "http:" &&
    (requestUrl.hostname === "127.0.0.1" || requestUrl.hostname === "localhost") &&
    requestUrl.port === "5000"
  ) {
    return "http://127.0.0.1:5000";
  }
  const approvedHostedOrigin = normalizeApprovedHostedOrigin(configuredHostedOrigin);
  if (requestUrl.protocol === "https:" && requestUrl.origin === approvedHostedOrigin) {
    return approvedHostedOrigin;
  }
  throw new Error("The application origin is not approved for account email.");
}

/** Return a canonical HTTPS origin, or null when a configured value is absent or unsafe. */
export function normalizeApprovedHostedOrigin(value: unknown): string | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  try {
    const url = new URL(value.trim());
    if (
      url.protocol !== "https:" ||
      url.username !== "" ||
      url.password !== "" ||
      url.pathname !== "/" ||
      url.search !== "" ||
      url.hash !== ""
    ) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

export function buildEmailConfirmationRedirect(
  requestUrl: URL,
  configuredHostedOrigin?: unknown,
  next: string = "/onboarding",
): string {
  const redirect = new URL(
    "/auth/confirm",
    resolveApprovedAccountEmailOrigin(requestUrl, configuredHostedOrigin),
  );
  redirect.searchParams.set("next", normalizeAuthNext(next, "/onboarding"));
  return redirect.toString();
}

/** The recovery email must return to the recovery-only route. No other path or parameter is allowed. */
export function buildPasswordRecoveryRedirect(
  requestUrl: URL,
  configuredHostedOrigin?: unknown,
): string {
  return new URL(
    "/reset-password",
    resolveApprovedAccountEmailOrigin(requestUrl, configuredHostedOrigin),
  ).toString();
}
