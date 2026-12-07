import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Award, EyeOff, Gift, Info, Trophy } from "lucide-react";
import { CommunityShell } from "@/components/layout/community-shell";
import { Avatar, Badge, Card, Chip } from "@/components/ui";
import {
  LEADERBOARD_WINDOWS,
  type LeaderboardEntry,
  type LeaderboardMe,
  type LeaderboardWindow,
} from "@/features/gamification/contracts";
import { getCommunityLeaderboard } from "@/features/gamification/gamification.functions";
import { getCommunityLevelRewards } from "@/features/community/community.functions";
import type { LevelReward } from "@/features/community/community-wire";
import { loadCatalogForRoute } from "@/features/learning/catalog-loader";
import { resolveRuntimeDataMode } from "@/features/shared/runtime-mode";
import { cn, formatCompact } from "@/lib/utils";

export const Route = createFileRoute("/c/$communityId/leaderboard")({
  validateSearch: (search: Record<string, unknown>) => ({
    window:
      typeof search.window === "string" &&
      (LEADERBOARD_WINDOWS as readonly string[]).includes(search.window)
        ? (search.window as LeaderboardWindow)
        : ("all" as LeaderboardWindow),
  }),
  loaderDeps: ({ search }) => ({ window: search.window }),
  loader: async ({ params, deps }) => {
    const catalog = await loadCatalogForRoute();
    const community = catalog.communities.find((item) => item.slug === params.communityId);
    if (!community) throw notFound();
    const mode = await resolveRuntimeDataMode();
    if (mode === "fixtures") {
      return {
        community,
        connected: false,
        entries: [] as LeaderboardEntry[],
        me: null as LeaderboardMe | null,
        rewards: [] as LevelReward[],
        window: deps.window,
      };
    }
    const [result, rewardsResult] = await Promise.all([
      getCommunityLeaderboard({ data: { communityId: community.id, window: deps.window } }),
      getCommunityLevelRewards({ data: { communityId: community.id } }),
    ]);
    const data = result.ok ? result.data : { entries: [], me: null };
    return {
      community,
      connected: true,
      entries: [...data.entries],
      me: data.me,
      // Rewards the creator actually configured; empty means none are promised yet.
      rewards: rewardsResult.ok ? [...rewardsResult.data] : [],
      window: deps.window,
    };
  },
  head: ({ loaderData }) => ({
    meta: [{ title: `Leaderboard · ${loaderData?.community.name ?? "The Scenes"}` }],
  }),
  component: LeaderboardPage,
});

const WINDOW_LABELS: Record<LeaderboardWindow, string> = {
  week: "This week",
  month: "This month",
  all: "All time",
};

// The default level ladder: names and thresholds only. Rewards belong to the creator and are read
// from their configuration, so nothing here promises a perk that was never set up.
const levels = [
  { level: 1, name: "Starter", points: 0 },
  { level: 2, name: "Contributor", points: 50 },
  { level: 3, name: "Builder", points: 150 },
  { level: 4, name: "Reviewer", points: 300 },
  { level: 5, name: "Practitioner", points: 600 },
  { level: 6, name: "Specialist", points: 1000 },
  { level: 7, name: "Mentor", points: 1600 },
  { level: 8, name: "Lead", points: 2400 },
  { level: 9, name: "Principal", points: 3600 },
  { level: 10, name: "Guild elder", points: 5000 },
];
type Row = {
  id: string;
  name: string;
  handle: string;
  headline: string;
  level: number;
  levelName: string;
  points: number;
  score: number;
  avatarUrl?: string;
  online: boolean;
  isYou: boolean;
};

function LeaderboardPage() {
  const { community, connected, entries, me, rewards, window } = Route.useLoaderData();
  const router = useRouter();
  const [windowBusy, setWindowBusy] = useState(false);

  // Each window is a real server read: the loader re-runs and the database re-ranks the ledger.
  const changeWindow = async (next: LeaderboardWindow) => {
    if (next === window || windowBusy) return;
    setWindowBusy(true);
    try {
      await router.navigate({
        to: "/c/$communityId/leaderboard",
        params: { communityId: community.slug },
        search: { window: next },
        replace: true,
      });
    } finally {
      setWindowBusy(false);
    }
  };
  const [privateMode, setPrivateMode] = useState(false);

  const rows = useMemo<Row[]>(() => {
    if (connected) {
      return entries.map((entry) => ({
        id: entry.userId,
        name: entry.displayName,
        handle: entry.handle,
        headline: "",
        level: entry.level,
        levelName: entry.levelName,
        points: entry.points,
        score: entry.points,
        online: true,
        isYou: me?.userId === entry.userId,
      }));
    }
    // No rankings are invented when there is no connected catalogue. A leaderboard built from
    // multiplied sample points would look like real standings and would be a lie.
    return [] as Row[];
  }, [connected, entries, me]);

  const currentRank = connected ? (me?.rank ?? 0) : rows.findIndex((row) => row.isYou) + 1;
  const currentLevel = me?.level ?? 1;

  const rewardByLevel = useMemo(
    () => new Map(rewards.map((reward) => [reward.level, reward.reward])),
    [rewards],
  );

  const connectedLevels = useMemo(() => {
    const seen = new Map<number, string>();
    for (const row of rows) seen.set(row.level, row.levelName);
    if (me) seen.set(me.level, me.levelName);
    return [...seen.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([level, name]) => ({ level, name }));
  }, [rows, me]);

  return (
    <CommunityShell community={community} active="leaderboard">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-5xl px-4 py-7 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <p className="text-[11px] font-bold tracking-[0.14em] text-indigo-700 uppercase">
                  {connected ? "Participation" : "Participation preview"}
                </p>
                {connected ? (
                  <Badge tone="green">Live</Badge>
                ) : (
                  <Badge tone="amber">Policy not final</Badge>
                )}
              </div>
              <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-slate-950">
                Leaderboard
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                {connected
                  ? "Recognises useful participation earned inside this community."
                  : "A fixture concept for recognising useful participation — not a production scoring policy."}
              </p>
            </div>
            {connected ? (
              <div className="flex gap-2">
                {LEADERBOARD_WINDOWS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => void changeWindow(value)}
                    disabled={windowBusy}
                    aria-pressed={window === value}
                    className={cn(
                      "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60",
                      window === value
                        ? "border-indigo-700 bg-indigo-700 text-white"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300",
                    )}
                  >
                    {WINDOW_LABELS[value]}
                  </button>
                ))}
              </div>
            ) : (
              <Chip active>All time</Chip>
            )}
          </div>
        </div>
      </section>
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        {connected ? (
          <Card className="mb-5 flex flex-wrap items-center gap-3 p-4">
            <Trophy className="h-5 w-5 shrink-0 text-indigo-700" />
            <p className="min-w-0 flex-1 text-xs leading-5 text-slate-600">
              Points are awarded for real participation in this community — joining, completing
              lessons, posting, commenting and RSVPing to events. Public ranking visibility stays a
              product decision; you can hide names on this page at any time.
            </p>
            <button
              type="button"
              onClick={() => setPrivateMode((value) => !value)}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700"
            >
              <EyeOff className="h-3.5 w-3.5" /> {privateMode ? "Show names" : "Hide names"}
            </button>
          </Card>
        ) : (
          <Card className="mb-5 flex flex-wrap items-center gap-3 border-amber-200 bg-amber-50 p-4">
            <Info className="h-5 w-5 shrink-0 text-amber-700" />
            <p className="min-w-0 flex-1 text-xs leading-5 text-amber-950">
              Leaderboards are marked <strong>NEEDS DECISION</strong> in product requirements
              because public rank can harm privacy and motivation. This UI is a reversible fixture
              only.
            </p>
            <button
              type="button"
              onClick={() => setPrivateMode((value) => !value)}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-amber-300 bg-white px-3 text-xs font-bold text-amber-900"
            >
              <EyeOff className="h-3.5 w-3.5" /> {privateMode ? "Show names" : "Hide names"}
            </button>
          </Card>
        )}

        {rows.length ? (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              {rows.slice(0, 3).map((row, index) => (
                <Card
                  key={row.id}
                  className={cn(
                    "p-5 text-center",
                    index === 0 && "border-amber-300 bg-amber-50/50",
                  )}
                >
                  <span
                    className={cn(
                      "mx-auto mb-3 flex h-9 w-9 items-center justify-center rounded-full font-display text-sm font-extrabold",
                      index === 0
                        ? "bg-amber-400 text-amber-950"
                        : index === 1
                          ? "bg-slate-300 text-slate-800"
                          : "bg-clay-200 text-clay-700",
                    )}
                  >
                    {index + 1}
                  </span>
                  <Avatar
                    name={row.name}
                    src={row.avatarUrl}
                    size={58}
                    className="mx-auto"
                    online={row.online}
                  />
                  <h2 className="mt-3 text-sm font-bold text-slate-900">
                    {privateMode && !row.isYou ? `Member ${index + 1}` : row.name}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">{row.levelName}</p>
                  <p className="mt-3 font-display text-2xl font-extrabold tabular-nums text-slate-900">
                    {formatCompact(row.score)}
                  </p>
                  <p className="text-[10px] font-bold tracking-wide text-slate-600 uppercase">
                    {connected ? "points" : "fixture points"}
                  </p>
                </Card>
              ))}
            </div>

            <Card className="mt-5 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold tracking-[0.12em] text-slate-500 uppercase">
                    Levels &amp; rewards
                  </p>
                  <h2 className="mt-1 font-display text-lg font-extrabold text-slate-900">
                    {connected
                      ? "Levels earned in this community"
                      : "Ten levels, earned by useful participation"}
                  </h2>
                </div>
                <Gift className="h-5 w-5 text-indigo-700" />
              </div>
              {connected ? (
                <>
                  <p className="mt-2 text-xs leading-5 text-slate-500">
                    Levels are set per community. Your next level unlocks at{" "}
                    <strong className="text-slate-700">
                      {me?.nextMinPoints ? `${formatCompact(me.nextMinPoints)} points` : "—"}
                    </strong>
                    .
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {connectedLevels.map((item) => (
                      <span
                        key={item.level}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold",
                          item.level <= currentLevel
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : "border-slate-200 bg-white text-slate-600",
                        )}
                      >
                        L{item.level} · {item.name}
                      </span>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <p className="mt-2 text-xs leading-5 text-slate-500">
                    Level names, point thresholds and rewards are a fixture concept. The live policy
                    is still a product decision; rewards here are platform access, never guaranteed
                    provider capacity.
                  </p>
                  <ol className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                    {levels.map((item) => {
                      const unlocked = item.level <= currentLevel;
                      // The creator's configured reward wins; the ladder is only the level name and
                      // threshold. No promise is printed for a level the creator has not attached.
                      const reward = rewardByLevel.get(item.level);
                      return (
                        <li
                          key={item.level}
                          className={cn(
                            "rounded-lg border p-3",
                            unlocked
                              ? "border-emerald-200 bg-emerald-50/60"
                              : "border-slate-200 bg-white",
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] font-bold text-slate-500">
                              L{item.level}
                            </span>
                            <span className="text-[10px] font-semibold text-slate-400">
                              {formatCompact(item.points)}+
                            </span>
                          </div>
                          <p className="mt-1 text-sm font-bold text-slate-900">{item.name}</p>
                          <p className="mt-0.5 text-[11px] leading-4 text-slate-500">
                            {reward ?? "Reward not set yet"}
                          </p>
                          {unlocked ? (
                            <p className="mt-1 text-[10px] font-bold tracking-wide text-emerald-700 uppercase">
                              Unlocked
                            </p>
                          ) : null}
                        </li>
                      );
                    })}
                  </ol>
                </>
              )}
            </Card>

            {rows.length > 3 ? (
              <Card className="mt-5 overflow-hidden">
                <div className="grid grid-cols-[48px_1fr_auto_auto] gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-[10px] font-bold tracking-[0.12em] text-slate-500 uppercase">
                  <span>Rank</span>
                  <span>Member</span>
                  <span>Level</span>
                  <span>Points</span>
                </div>
                {rows.slice(3).map((row, index) => (
                  <div
                    key={row.id}
                    className={cn(
                      "grid grid-cols-[48px_1fr_auto_auto] items-center gap-3 border-b border-slate-100 px-4 py-3 last:border-0",
                      row.isYou && "bg-indigo-50",
                    )}
                  >
                    <span className="font-mono text-xs font-bold text-slate-500">{index + 4}</span>
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={row.name} src={row.avatarUrl} size={34} online={row.online} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {privateMode && !row.isYou ? `Member ${index + 4}` : row.name}
                          {row.isYou ? " (you)" : ""}
                        </p>
                        <p className="truncate text-xs text-slate-500">{row.headline}</p>
                      </div>
                    </div>
                    <Badge tone="outline">L{row.level}</Badge>
                    <span className="text-right font-mono text-xs font-bold tabular-nums text-slate-800">
                      {formatCompact(row.score)}
                    </span>
                  </div>
                ))}
              </Card>
            ) : null}
          </>
        ) : (
          <Card className="p-8 text-center">
            <Trophy className="mx-auto h-6 w-6 text-slate-400" />
            <h2 className="mt-3 font-display text-lg font-extrabold text-slate-900">
              No points on the board yet
            </h2>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              Join the community, complete a lesson, post or RSVP to an event and points will appear
              here.
            </p>
          </Card>
        )}

        <Card className="mt-5 flex items-center gap-4 bg-indigo-700 p-5 text-white">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10">
            <Trophy className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">
              {currentRank
                ? `Your position: #${currentRank}`
                : connected
                  ? "You are not ranked yet"
                  : "Your preview position: —"}
            </p>
            <p className="mt-0.5 text-xs text-indigo-100">
              {connected
                ? `You have ${formatCompact(me?.points ?? 0)} points at ${me?.levelName ?? "your current level"}.`
                : "Points are derived from static member fixtures, not tracked behaviour."}
            </p>
          </div>
          <Award className="h-5 w-5 text-indigo-200" />
        </Card>
      </div>
    </CommunityShell>
  );
}
