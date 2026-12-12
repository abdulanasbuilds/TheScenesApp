import { createFileRoute, notFound } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { MapPin, Search, Users } from "lucide-react";
import { CommunityShell } from "@/components/layout/community-shell";
import { Avatar, Badge, Card, Chip, EmptyState, Select } from "@/components/ui";
import { members as fixtureMembers } from "@/data/seed";
import { getCommunityRoster } from "@/features/gamification/gamification.functions";
import { captureMembers } from "@/features/marketing/capture-hook";
import { loadCatalogForRoute } from "@/features/learning/catalog-loader";
import { resolveRuntimeDataMode } from "@/features/shared/runtime-mode";
import { formatCompact } from "@/lib/utils";

export const Route = createFileRoute("/c/$communityId/members")({
  loader: async ({ params }) => {
    const catalog = await loadCatalogForRoute();
    const community = catalog.communities.find((item) => item.slug === params.communityId);
    if (!community) throw notFound();
    const mode = await resolveRuntimeDataMode();
    if (mode === "fixtures") {
      return { community, connected: false, members: [] as DirectoryRow[] };
    }
    const result = await getCommunityRoster({ data: { communityId: community.id } });
    const members: DirectoryRow[] = (result.ok ? result.data.members : []).map((member) => ({
      id: member.id,
      name: member.displayName,
      handle: member.handle,
      headline: member.headline ?? "",
      location: "",
      role: member.role,
      online: true,
      points: member.points,
      level: member.level,
      levelLabel: member.levelName,
      hasAvatar: false,
    }));
    return { community, connected: true, members };
  },
  head: ({ loaderData }) => ({
    meta: [{ title: `Members · ${loaderData?.community.name ?? "The Scenes"}` }],
  }),
  component: MembersDirectoryPage,
});

type DirectoryRow = {
  id: string;
  name: string;
  handle: string;
  headline: string;
  location: string;
  role: string;
  online: boolean;
  points: number;
  level: number;
  levelLabel: string;
  hasAvatar: boolean;
  avatarUrl?: string;
  communities?: string[];
};

function MembersDirectoryPage() {
  const { community, connected, members } = Route.useLoaderData();
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("all");
  const [status, setStatus] = useState("all");

  const directory = useMemo<DirectoryRow[]>(() => {
    const captured = captureMembers();
    const rows: DirectoryRow[] = captured
      ? captured.map((member) => ({
          id: member.id,
          name: member.name,
          handle: member.handle,
          headline: member.headline,
          location: member.location,
          role: member.role,
          online: member.online,
          points: member.points,
          level: member.level,
          levelLabel: `Level ${member.level}`,
          hasAvatar: Boolean(member.avatarUrl),
          ...(member.avatarUrl ? { avatarUrl: member.avatarUrl } : {}),
          communities: member.communities,
        }))
      : connected
        ? members
        : fixtureMembers.map((member) => ({
            id: member.id,
            name: member.name,
            handle: member.handle,
            headline: member.headline,
            location: member.location,
            role: member.role,
            online: member.online,
            points: member.points,
            level: member.level,
            levelLabel: `Level ${member.level}`,
            hasAvatar: Boolean(member.avatarUrl),
            ...(member.avatarUrl ? { avatarUrl: member.avatarUrl } : {}),
            communities: member.communities,
          }));
    return rows.filter((member) => {
      const communityMatch = captureMembers()?.length
        ? true
        : connected || (member.communities?.includes(community.slug) ?? false);
      const queryMatch =
        !query.trim() ||
        `${member.name} ${member.handle} ${member.headline} ${member.location}`
          .toLowerCase()
          .includes(query.trim().toLowerCase());
      const roleMatch = role === "all" || member.role.toLowerCase() === role;
      const statusMatch =
        status === "all" || (status === "online" ? member.online : !member.online);
      return communityMatch && queryMatch && roleMatch && statusMatch;
    });
  }, [community.slug, connected, members, query, role, status]);

  const locations = useMemo(() => {
    const counts = new Map<string, number>();
    directory.forEach((member) => {
      const city = member.location.split(",")[0]?.trim();
      if (!city) return;
      counts.set(city, (counts.get(city) ?? 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([city, count]) => ({ city, count }))
      .sort((a, b) => b.count - a.count || a.city.localeCompare(b.city))
      .slice(0, 6);
  }, [directory]);

  const total = captureMembers()?.length ?? (connected ? members.length : community.members);

  return (
    <CommunityShell community={community} active="members">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold tracking-[0.14em] text-indigo-700 uppercase">
                People in this room
              </p>
              <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-slate-950">
                Members
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                {total > 0 ? `${formatCompact(total)} members` : "Be one of the first members"}
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <label htmlFor="member-search" className="sr-only">
                Search members
              </label>
              <input
                id="member-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search name or handle"
                className="h-10 w-full rounded-lg border border-slate-300 pr-3 pl-9 text-sm focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 focus:outline-none"
              />
            </div>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            {connected ? null : (
              <>
                <Chip active={status === "all"} onClick={() => setStatus("all")}>
                  Everyone
                </Chip>
                <Chip active={status === "online"} onClick={() => setStatus("online")}>
                  <span
                    className="mr-1.5 inline-block h-2 w-2 rounded-full bg-emerald-500 align-middle"
                    aria-hidden="true"
                  />
                  Online
                </Chip>
                <Chip active={status === "offline"} onClick={() => setStatus("offline")}>
                  Offline
                </Chip>
              </>
            )}
            <Select
              value={role}
              onChange={(event) => setRole(event.target.value)}
              className="ml-auto w-36 border-0 bg-slate-50"
              aria-label="Filter members by role"
            >
              <option value="all">All roles</option>
              <option value="owner">Owner</option>
              <option value="admin">Admin</option>
              <option value="moderator">Moderator</option>
              <option value="member">Member</option>
            </Select>
          </div>
        </div>
      </section>
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {connected ? null : (
          <Card className="mb-5 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-indigo-700" />
                <h2 className="font-display text-base font-extrabold text-slate-900">
                  Where members are
                </h2>
              </div>
              <span className="text-xs text-slate-500">
                Top cities from member profiles · interactive map coming soon
              </span>
            </div>
            {locations.length ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {locations.map((place) => (
                  <span
                    key={place.city}
                    className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700"
                  >
                    {place.city}
                    <span className="rounded-full bg-white px-1.5 text-[10px] font-bold text-indigo-700 ring-1 ring-slate-200">
                      {place.count}
                    </span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-500">
                No member locations match the current filters.
              </p>
            )}
          </Card>
        )}

        <div className="mb-4 flex items-center justify-between">
          <p className="text-sm font-bold text-slate-900">
            {directory.length} {connected ? "members" : "preview profiles"}
          </p>
          <p className="text-xs text-slate-500">Sorted by recent activity</p>
        </div>
        {directory.length ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {directory.map((member) => (
              <a
                key={member.id}
                href={`/c/${community.slug}/members/${member.id}`}
                className="rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300"
              >
                <div className="flex items-start gap-3">
                  <Avatar
                    name={member.name}
                    src={member.avatarUrl}
                    size={48}
                    online={member.online}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-sm font-bold text-slate-900">{member.name}</h2>
                      {member.role.toLowerCase() !== "member" ? (
                        <Badge tone="indigo">{member.role}</Badge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">@{member.handle}</p>
                  </div>
                </div>
                <p className="mt-3 line-clamp-2 min-h-10 text-sm leading-5 text-slate-600">
                  {member.headline || "No headline yet."}
                </p>
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    {member.location ? (
                      <>
                        <MapPin className="h-3.5 w-3.5" /> {member.location.split(",")[0]}
                      </>
                    ) : (
                      <span className="text-slate-400">{community.name}</span>
                    )}
                  </span>
                  <span className="font-semibold text-slate-700">
                    {member.levelLabel} · {formatCompact(member.points)} pts
                  </span>
                </div>
              </a>
            ))}
          </div>
        ) : (
          <EmptyState
            type="filtered"
            icon={<Users className="h-5 w-5" />}
            title="No members match"
            description="Try a different name, role or activity filter."
            helperText="Clearing the filters shows every member again."
          />
        )}
      </div>
    </CommunityShell>
  );
}
