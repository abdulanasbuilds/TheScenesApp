import { redirect } from "@tanstack/react-router";
import { getCurrentViewer } from "./auth.functions";
import { normalizeAuthNext } from "./redirects";
import { resolveRuntimeDataMode } from "../shared/runtime-mode";

/**
 * Server-side (and route-loader) guard for authenticated application routes.
 *
 * In fixture mode the preview is intentionally open. In every connected mode the verified viewer is
 * re-read from the server; a missing or expired session is sent to the sign-in page with an approved
 * return path. Callers must not treat the returned viewer as authorization for a write: write calls
 * re-verify the principal on the server.
 */
export async function requireAuthenticatedViewer(next: string) {
  if ((await resolveRuntimeDataMode()) === "fixtures") return null;
  const result = await getCurrentViewer({ data: undefined });
  if (!result.ok || !result.data) {
    throw redirect({
      to: "/login",
      search: { confirmation: undefined, reset: undefined, next: normalizeAuthNext(next) },
    });
  }
  return result.data;
}
