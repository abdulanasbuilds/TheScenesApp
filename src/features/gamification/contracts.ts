import { z } from "zod";

/**
 * Gamification contracts.
 *
 * Participation is real: points are awarded by append-only database triggers and read back through
 * two caller-bound functions. These DTOs mirror the `community_roster` and `community_leaderboard`
 * projections.
 */

export const communityIdQuerySchema = z.object({ communityId: z.string().uuid() });

/** The date windows the leaderboard can rank. The database filters the points ledger by created_at. */
export const LEADERBOARD_WINDOWS = ["week", "month", "all"] as const;
export type LeaderboardWindow = (typeof LEADERBOARD_WINDOWS)[number];

export const leaderboardQuerySchema = z.object({
  communityId: z.string().uuid(),
  window: z.enum(LEADERBOARD_WINDOWS),
});

export const gamificationMemberSchema = z.object({
  id: z.string().uuid(),
  displayName: z.string(),
  handle: z.string(),
  headline: z.string().nullable(),
  role: z.string(),
  points: z.number().int(),
  level: z.number().int(),
  levelName: z.string(),
});

export type GamificationMember = z.infer<typeof gamificationMemberSchema>;

export const communityRosterSchema = z.object({
  ok: z.boolean(),
  code: z.string().optional(),
  returned: z.number().int().optional(),
  members: z.array(gamificationMemberSchema).default([]),
});

export const leaderboardEntrySchema = z.object({
  userId: z.string().uuid(),
  displayName: z.string(),
  handle: z.string(),
  points: z.number().int(),
  rank: z.number().int(),
  level: z.number().int(),
  levelName: z.string(),
});

export type LeaderboardEntry = z.infer<typeof leaderboardEntrySchema>;

export const leaderboardMeSchema = z.object({
  userId: z.string().uuid(),
  points: z.number().int(),
  rank: z.number().int(),
  level: z.number().int(),
  levelName: z.string(),
  nextMinPoints: z.number().int().nullable(),
});

export type LeaderboardMe = z.infer<typeof leaderboardMeSchema>;

export const communityLeaderboardSchema = z.object({
  ok: z.boolean(),
  code: z.string().optional(),
  entries: z.array(leaderboardEntrySchema).default([]),
  me: leaderboardMeSchema.nullable().default(null),
});

export type CommunityRoster = Readonly<{
  members: readonly GamificationMember[];
  returned: number;
}>;

export type CommunityLeaderboard = Readonly<{
  entries: readonly LeaderboardEntry[];
  me: LeaderboardMe | null;
}>;
