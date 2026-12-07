import "@tanstack/react-start/server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "../../../db/database.types";
import {
  communityLeaderboardSchema,
  communityRosterSchema,
  type CommunityLeaderboard,
  type CommunityRoster,
  type LeaderboardWindow,
} from "../../features/gamification/contracts";

type RosterResult = Readonly<{ ok: boolean; code?: string; members: CommunityRoster["members"] }>;
type LeaderboardResult = Readonly<{
  ok: boolean;
  code?: string;
  entries: CommunityLeaderboard["entries"];
  me: CommunityLeaderboard["me"];
}>;

/**
 * Participation reads. Both functions derive the caller inside the database and require an active
 * profile, so this repository adds no privilege of its own.
 */
export class GamificationRepository {
  constructor(private readonly client: SupabaseClient<Database>) {}

  async communityRoster(communityId: string, limit = 200): Promise<RosterResult> {
    const { data, error } = await this.client.rpc("community_roster", {
      p_community_id: communityId,
      p_limit: limit,
    });
    if (error) throw error;
    const parsed = communityRosterSchema.safeParse((data ?? null) as Json);
    if (!parsed.success) return { ok: false, code: "unavailable", members: [] };
    return {
      ok: parsed.data.ok,
      ...(parsed.data.code ? { code: parsed.data.code } : {}),
      members: parsed.data.members,
    };
  }

  /** Standings for a real date window ("week" | "month" | "all"), not a client-side relabel. */
  async communityLeaderboardWindow(
    communityId: string,
    window: LeaderboardWindow,
  ): Promise<LeaderboardResult> {
    const { data, error } = await this.client.rpc("community_leaderboard_window", {
      p_community_id: communityId,
      p_window: window,
    });
    if (error) throw error;
    const parsed = communityLeaderboardSchema.safeParse((data ?? null) as Json);
    if (!parsed.success) return { ok: false, code: "unavailable", entries: [], me: null };
    return {
      ok: parsed.data.ok,
      ...(parsed.data.code ? { code: parsed.data.code } : {}),
      entries: parsed.data.entries,
      me: parsed.data.me,
    };
  }
}
