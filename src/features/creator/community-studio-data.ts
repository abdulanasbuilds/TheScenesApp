import { useCallback, useEffect, useState } from "react";
import {
  getCommunityLevelRewards,
  getCommunityLinks,
  getCommunityJoinQuestions,
  getCommunityPostCategories,
} from "@/features/community/community.functions";
import type {
  CommunityFeedCategory,
  CommunityLink,
  LevelReward,
  MembershipQuestion,
} from "@/features/community/community-wire";

export type CommunityStudioData = Readonly<{
  questions: MembershipQuestion[];
  links: CommunityLink[];
  rewards: LevelReward[];
  categories: CommunityFeedCategory[];
}>;

type Status = "idle" | "loading" | "ready" | "error";

/**
 * Loads the creator-managed community configuration through the same read services members use.
 * RLS decides what a caller may see, so a member who is not a manager simply receives nothing to
 * edit rather than a fabricated configuration.
 */
export function useCommunityStudioData(communityId: string | undefined) {
  const [data, setData] = useState<CommunityStudioData>({
    questions: [],
    links: [],
    rewards: [],
    categories: [],
  });
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!communityId) {
      setStatus("idle");
      return;
    }
    setStatus("loading");
    const [questions, links, rewards, categories] = await Promise.all([
      getCommunityJoinQuestions({ data: { communityId } }),
      getCommunityLinks({ data: { communityId } }),
      getCommunityLevelRewards({ data: { communityId } }),
      getCommunityPostCategories({ data: { communityId } }),
    ]);
    if (!questions.ok) {
      setError(questions.error.message);
      setStatus("error");
      return;
    }
    setData({
      questions: questions.data,
      links: links.ok ? links.data : [],
      rewards: rewards.ok ? rewards.data : [],
      categories: categories.ok ? categories.data : [],
    });
    setStatus("ready");
  }, [communityId]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  return { data, status, error, reload: load };
}
