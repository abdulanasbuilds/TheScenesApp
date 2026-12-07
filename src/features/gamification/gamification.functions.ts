import { createServerFn } from "@tanstack/react-start";
import { nonThrowingTypedPassthrough } from "../shared/contracts";
import { withSafeHandler } from "../shared/safe-handler";
import { communityIdQuerySchema, leaderboardQuerySchema } from "./contracts";

export const getCommunityRoster = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(communityIdQuerySchema, async ({ data }) => {
      const { getCommunityRoster: read } =
        await import("../../server/services/gamification.service.server");
      return read(data.communityId);
    }),
  );

/**
 * Standings for a real date window. "week" and "month" filter the points ledger by award time inside
 * the database; they are not a relabelled all-time total.
 */
export const getCommunityLeaderboard = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(leaderboardQuerySchema, async ({ data }) => {
      const { getCommunityLeaderboard: read } =
        await import("../../server/services/gamification.service.server");
      return read(data.communityId, data.window);
    }),
  );
