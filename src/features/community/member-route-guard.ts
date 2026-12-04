import { redirect } from "@tanstack/react-router";
import { resolveRuntimeDataMode } from "../shared/runtime-mode";

/**
 * The `/c/*` member surfaces currently render the deterministic fixture experience. In a connected
 * deployment they must never show fixture posts, members or events. Send the visitor to the real
 * public community page instead of an operator diagnostic page.
 *
 * Fixture mode keeps the full preview experience for local development and the browser suite.
 */
export async function redirectConnectedMemberRoute(communityId: string): Promise<void> {
  if ((await resolveRuntimeDataMode()) === "fixtures") return;
  throw redirect({ href: `/communities/${encodeURIComponent(communityId)}` });
}
