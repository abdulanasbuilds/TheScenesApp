import { createServerFn } from "@tanstack/react-start";
import { nonThrowingTypedPassthrough } from "../shared/contracts";
import { withSafeHandler } from "../shared/safe-handler";
import { communityIdQuerySchema } from "./contracts";

export const getCommunityRoster = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(communityIdQuerySchema, async ({ data }) => {
      const { getCommunityRoster: read } =
        await import("../../server/services/gamification.service.server");
      return read(data.communityId);
    }),
  );

export const getCommunityLeaderboard = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(communityIdQuerySchema, async ({ data }) => {
      const { getCommunityLeaderboard: read } =
        await import("../../server/services/gamification.service.server");
      return read(data.communityId);
    }),
  );
