import "@tanstack/react-start/server-only";
import { applyPrivateNoStoreResponse } from "../http/errors.server";
import { GamificationRepository } from "../repositories/gamification.repository.server";
import { getVerifiedPrincipal } from "../supabase/auth.server";
import { createRequestSupabaseClient } from "../supabase/server-client.server";
import { PublicAppError } from "../../features/shared/safe-handler";
import type {
  CommunityLeaderboard,
  CommunityRoster,
  LeaderboardWindow,
} from "../../features/gamification/contracts";

function mapFailure(code: string | undefined): PublicAppError {
  switch (code) {
    case "not_authenticated":
      return new PublicAppError("UNAUTHENTICATED", "Sign in to view this community.");
    case "forbidden":
      return new PublicAppError("FORBIDDEN", "You do not have access to this community.");
    case "not_found":
      return new PublicAppError("NOT_FOUND", "That community no longer exists.");
    default:
      return new PublicAppError("UNAVAILABLE", "Could not load participation right now.");
  }
}

/** The member directory with real points and resolved level for a readable community. */
export async function getCommunityRoster(communityId: string): Promise<CommunityRoster> {
  applyPrivateNoStoreResponse();
  const principal = await getVerifiedPrincipal();
  if (!principal) throw new PublicAppError("UNAUTHENTICATED", "Sign in to view members.");
  const repo = new GamificationRepository(createRequestSupabaseClient());
  const result = await repo.communityRoster(communityId);
  if (!result.ok) throw mapFailure(result.code);
  return { members: result.members, returned: result.members.length };
}

/** The top members by points plus the caller's own standing. */
export async function getCommunityLeaderboard(
  communityId: string,
  window: LeaderboardWindow,
): Promise<CommunityLeaderboard> {
  applyPrivateNoStoreResponse();
  const principal = await getVerifiedPrincipal();
  if (!principal) throw new PublicAppError("UNAUTHENTICATED", "Sign in to view the leaderboard.");
  const repo = new GamificationRepository(createRequestSupabaseClient());
  const result = await repo.communityLeaderboardWindow(communityId, window);
  if (!result.ok) throw mapFailure(result.code);
  return { entries: result.entries, me: result.me };
}
