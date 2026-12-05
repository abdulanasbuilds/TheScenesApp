import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import {
  Award,
  CalendarDays,
  Check,
  Flag,
  Link2,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  ShieldCheck,
  Users,
} from "lucide-react";
import { PostCard } from "@/components/domain/cards";
import { CommunityShell } from "@/components/layout/community-shell";
import {
  Avatar,
  Badge,
  Button,
  Card,
  Dropdown,
  DropdownContent,
  DropdownItem,
  DropdownSeparator,
  DropdownTrigger,
  FeatureTeaserModal,
} from "@/components/ui";
import type { Community } from "@/data/types";
import { communities, creators, getCreator, getMember, posts } from "@/data/seed";
import { getCommunityRoster } from "@/features/gamification/gamification.functions";
import { loadCatalogForRoute } from "@/features/learning/catalog-loader";
import { resolveRuntimeDataMode } from "@/features/shared/runtime-mode";
import { formatDate, formatCompact } from "@/lib/utils";
import { useToast } from "@/store/app-store";

type ProfileView = {
  id: string;
  name: string;
  handle: string;
  bio: string;
  location: string;
  avatarUrl: string | null;
  online: boolean;
  role: string;
  isCreator: boolean;
  joined: string;
  followers: number;
  level: number;
  levelLabel: string;
  points: number;
  badges: string[];
  communities: Community[];
};

export const Route = createFileRoute("/c/$communityId/members/$memberId")({
  loader: async ({ params }) => {
    const catalog = await loadCatalogForRoute();
    const community = catalog.communities.find((item) => item.slug === params.communityId);
    if (!community) throw notFound();
    const mode = await resolveRuntimeDataMode();

    if (mode === "fixtures") {
      const member = getMember(params.memberId);
      const creator = creators.find((item) => item.id === params.memberId);
      if (!member && !creator) throw notFound();
      const profile: ProfileView = member
        ? {
            id: member.id,
            name: member.name,
            handle: member.handle,
            bio: member.bio,
            location: member.location,
            avatarUrl: member.avatarUrl ?? null,
            online: member.online,
            role: member.role,
            isCreator: false,
            joined: member.joined,
            followers: 0,
            level: member.level,
            levelLabel: `Level ${member.level}`,
            points: member.points,
            badges: member.badges,
            communities: communities.filter((item) => member.communities.includes(item.slug)),
          }
        : {
            id: creator!.id,
            name: creator!.name,
            handle: creator!.handle,
            bio: creator!.bio,
            location: creator!.location,
            avatarUrl: creator!.avatarUrl ?? null,
            online: true,
            role: "Creator",
            isCreator: true,
            joined: "",
            followers: creator!.followers,
            level: 1,
            levelLabel: "Creator",
            points: 0,
            badges: [],
            communities: communities.filter((item) => creator!.communities.includes(item.slug)),
          };
      return { community, connected: false, profile };
    }

    const result = await getCommunityRoster({ data: { communityId: community.id } });
    const found = result.ok
      ? result.data.members.find((item) => item.id === params.memberId)
      : undefined;
    if (!found) throw notFound();
    const profile: ProfileView = {
      id: found.id,
      name: found.displayName,
      handle: found.handle,
      bio: found.headline ?? "",
      location: "",
      avatarUrl: null,
      online: true,
      role: found.role,
      isCreator: found.role.toLowerCase() === "owner",
      joined: "",
      followers: 0,
      level: found.level,
      levelLabel: found.levelName,
      points: found.points,
      badges: [],
      communities: [],
    };
    return { community, connected: true, profile };
  },
  head: ({ loaderData }) => ({
    meta: [{ title: `${loaderData?.profile.name ?? "Profile"} — The Scenes` }],
  }),
  component: MemberProfilePage,
});

function MemberProfilePage() {
  const { community, connected, profile } = Route.useLoaderData();
  const router = useRouter();
  const { toast } = useToast();
  const [following, setFollowing] = useState(false);
  const [messageTeaserOpen, setMessageTeaserOpen] = useState(false);
  const activity = connected ? [] : posts.filter((post) => post.authorId === profile.id);

  const copyProfileLink = async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      toast("Profile link copied", url);
    } catch {
      toast("Copy unavailable", `Copy this address manually: ${url}`);
    }
  };

  return (
    <CommunityShell community={community} active="members">
      <section className="border-b border-slate-200 bg-white">
        <div className="h-28 bg-indigo-700 sm:h-36" />
        <div className="mx-auto max-w-5xl px-4 pb-7 sm:px-6">
          <div className="-mt-11 flex flex-col gap-4 sm:-mt-12 sm:flex-row sm:items-end">
            <Avatar
              name={profile.name}
              src={profile.avatarUrl ?? undefined}
              size={96}
              className="ring-4 ring-white"
              online={profile.online}
            />
            <div className="min-w-0 flex-1 sm:pb-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl font-extrabold text-slate-950 sm:text-3xl">
                  {profile.name}
                </h1>
                {profile.isCreator ? (
                  <Badge tone="indigo">
                    <ShieldCheck className="h-3 w-3" /> Creator
                  </Badge>
                ) : profile.role.toLowerCase() !== "member" ? (
                  <Badge tone="indigo">{profile.role}</Badge>
                ) : null}
              </div>
              <p className="mt-0.5 text-sm text-slate-500">@{profile.handle}</p>
            </div>
            <div className="flex gap-2">
              <Button
                variant={following ? "secondary" : "primary"}
                size="sm"
                onClick={() => {
                  setFollowing((value) => !value);
                  toast(
                    following ? "Unfollowed" : "Profile followed",
                    "Stored only for this page session.",
                  );
                }}
              >
                {following ? <Check className="h-4 w-4" /> : null}
                {following ? "Following" : "Follow"}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setMessageTeaserOpen(true)}>
                <MessageCircle className="h-4 w-4" /> Message
              </Button>
              <Dropdown>
                <DropdownTrigger asChild>
                  <button
                    type="button"
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-300 text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                    aria-label="Profile actions"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                </DropdownTrigger>
                <DropdownContent>
                  <DropdownItem onSelect={() => void copyProfileLink()}>
                    <Link2 className="h-4 w-4" /> Copy profile link
                  </DropdownItem>
                  <DropdownItem
                    onSelect={() => void router.navigate({ href: `/c/${community.slug}/members` })}
                  >
                    <Users className="h-4 w-4" /> Member directory
                  </DropdownItem>
                  <DropdownSeparator />
                  <DropdownItem
                    onSelect={() =>
                      toast(
                        "Report not sent",
                        "Profile reporting requires the later moderation backend.",
                      )
                    }
                  >
                    <Flag className="h-4 w-4" /> Report profile
                  </DropdownItem>
                </DropdownContent>
              </Dropdown>
            </div>
          </div>
          {profile.bio ? (
            <p className="mt-5 max-w-3xl text-[15px] leading-7 text-slate-700">{profile.bio}</p>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-500">
            {profile.location ? (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-4 w-4" /> {profile.location}
              </span>
            ) : null}
            {profile.joined ? (
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-4 w-4" /> Joined {formatDate(profile.joined)}
              </span>
            ) : null}
            {profile.isCreator && profile.followers ? (
              <span>{formatCompact(profile.followers)} followers</span>
            ) : null}
          </div>
        </div>
      </section>
      <div className="mx-auto grid max-w-5xl gap-6 px-4 py-7 sm:px-6 lg:grid-cols-[minmax(0,1fr)_270px]">
        <div className="min-w-0">
          <div className="mb-4">
            <h2 className="font-display text-xl font-extrabold text-slate-900">
              Recent contributions
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {connected
                ? "Public activity in this community."
                : "Public activity in this community preview."}
            </p>
          </div>
          {activity.length ? (
            <div className="space-y-4">
              {activity.map((post) => (
                <PostCard key={post.id} post={post} />
              ))}
            </div>
          ) : (
            <Card className="p-8 text-center">
              <p className="font-display text-lg font-bold text-slate-900">No public posts yet</p>
              <p className="mt-1 text-sm text-slate-500">
                Contributions will appear here when this member posts.
              </p>
            </Card>
          )}
        </div>
        <aside className="space-y-4">
          <Card className="p-4">
            <h2 className="text-xs font-bold tracking-[0.12em] text-slate-500 uppercase">
              Community record
            </h2>
            <dl className="mt-3 space-y-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-500">Level</dt>
                <dd className="font-semibold text-slate-900">{profile.levelLabel}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Points</dt>
                <dd className="font-semibold text-slate-900">{formatCompact(profile.points)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Role</dt>
                <dd className="font-semibold text-slate-900">{profile.role}</dd>
              </div>
            </dl>
          </Card>
          {profile.badges.length ? (
            <Card className="p-4">
              <h2 className="flex items-center gap-2 text-xs font-bold tracking-[0.12em] text-slate-500 uppercase">
                <Award className="h-4 w-4 text-amber-600" /> Achievements
              </h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {profile.badges.map((badge) => (
                  <Badge key={badge} tone="amber">
                    {badge}
                  </Badge>
                ))}
              </div>
            </Card>
          ) : null}
          {profile.communities.length ? (
            <Card className="p-4">
              <h2 className="text-xs font-bold tracking-[0.12em] text-slate-500 uppercase">
                Also a member of
              </h2>
              <div className="mt-3 space-y-2">
                {profile.communities.map((item) => (
                  <a
                    key={item.id}
                    href={`/c/${item.slug}`}
                    className="flex items-center gap-2 rounded-lg p-2 hover:bg-slate-50"
                  >
                    <span
                      className="h-7 w-7 rounded-md"
                      style={{ backgroundColor: `hsl(${item.accentHue} 48% 38%)` }}
                    />
                    <span className="text-xs font-semibold text-slate-700">{item.name}</span>
                  </a>
                ))}
              </div>
            </Card>
          ) : null}
        </aside>
      </div>

      <FeatureTeaserModal
        open={messageTeaserOpen}
        onOpenChange={setMessageTeaserOpen}
        feature="Direct messaging"
        title="Direct messaging is coming soon"
        description={`Messaging ${profile.name} is not connected yet.`}
        points={[
          "Private messages need inboxes, abuse controls and notification delivery.",
          "No message is sent, stored or emailed when you open this.",
        ]}
      />
    </CommunityShell>
  );
}
