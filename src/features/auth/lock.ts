/**
 * Signed-in app lock.
 *
 * The Scenes is one application: once a member is signed in, the public marketing and
 * account-entry pages are not part of their experience, so a signed-in visitor is sent into the
 * app instead of being shown the public website.
 *
 * Only the public marketing/info pages and the account-entry pages are hidden. Discovery, public
 * community pages, creator profiles, search and the reset/confirm flows stay reachable so shared
 * public links and password recovery keep working.
 */

/** Exact paths a signed-in member never sees; they are sent to the app home instead. */
const LOCKED_EXACT: ReadonlySet<string> = new Set([
  "/",
  "/pricing",
  "/about",
  "/become-a-teacher",
  "/help",
  "/login",
  "/register",
  "/forgot-password",
]);

/** Path prefixes a signed-in member never sees (for example `/legal` and its pages). */
const LOCKED_PREFIXES: readonly string[] = ["/legal"];

/** The in-app home a locked-out member is sent to. */
export const SIGNED_IN_HOME = "/home";

/**
 * The destination for a signed-in visitor to `pathname`, or null when the page stays reachable.
 *
 * This is a navigation guard, not authorization: it only decides where a signed-in member lands.
 * Every protected route still verifies the session on the server.
 */
export function signedInRedirectTarget(pathname: string, authenticated: boolean): string | null {
  if (!authenticated) return null;
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (LOCKED_EXACT.has(normalized)) return SIGNED_IN_HOME;
  if (
    LOCKED_PREFIXES.some((prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`))
  ) {
    return SIGNED_IN_HOME;
  }
  return null;
}
