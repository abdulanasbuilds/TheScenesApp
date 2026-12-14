import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { usePostHog } from "@posthog/react";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  Globe2,
  Lock,
  MessagesSquare,
  Users,
} from "lucide-react";
import { EventCard } from "@/components/domain/cards";
import { PublicShell } from "@/components/layout/public-shell";
import {
  Avatar,
  Badge,
  Button,
  Card,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  buttonClass,
} from "@/components/ui";
import { MediaCover } from "@/components/domain/media-upload";
import { events, getCreator, posts } from "@/data/seed";
import type { EventItem } from "@/data/types";
import { toEventItems } from "@/features/events/event-adapter";
import { getPublicCommunityEvents } from "@/features/events/events.functions";
import {
  getCommunityBranding,
  getCommunityJoinQuestions,
  getCommunityLinks,
  getMyCommunityMembership,
  joinCommunityWithAnswers,
  requestCommunityMembership,
} from "@/features/community/community.functions";
import type { CommunityLink, MembershipQuestion } from "@/features/community/community-wire";
import type { PublicBranding } from "@/features/community/community-wire";
import { loadCatalogForRoute } from "@/features/learning/catalog-loader";
import { publicCommunityToCommunity } from "@/features/learning/catalog-adapter";
import { getPublicCommunityBySlug } from "@/features/learning/learning.functions";
import { resolveRuntimeDataMode } from "@/features/shared/runtime-mode";

import { formatCompact } from "@/lib/utils";
import { useApp, useToast } from "@/store/app-store";

export const Route = createFileRoute("/communities/$communityId")({
  loader: async ({ params }) => {
    const catalog = await loadCatalogForRoute();
    let community = catalog.communities.find((item) => item.slug === params.communityId);
    let publishedCourses = community
      ? catalog.courses.filter(
          (course) => course.communitySlug === community!.slug && course.status === "published",
        )
      : [];
    if (!community) {
      // Visibility does not decide whether a community has a homepage. A published community reached
      // through a direct link (unlisted, or a private invitation page) still renders.
      const direct = await getPublicCommunityBySlug({ data: { slug: params.communityId } });
      if (!direct.ok || !direct.data.community) throw notFound();
      community = publicCommunityToCommunity(direct.data.community);
      publishedCourses = [];
    }
    const mode = await resolveRuntimeDataMode();
    let publicEvents: EventItem[] = [];
    let branding: PublicBranding | null = null;
    let links: CommunityLink[] = [];
    let questions: MembershipQuestion[] = [];
    let myMembership: { status: string | null } = { status: null };
    if (mode !== "fixtures") {
      const result = await getPublicCommunityEvents({ data: { communityId: community.id } });
      publicEvents = result.ok ? toEventItems(result.data.events, community.slug) : [];
      const [brandingResult, linksResult, questionsResult, membershipResult] = await Promise.all([
        getCommunityBranding({ data: { communityId: community.id } }),
        getCommunityLinks({ data: { communityId: community.id } }),
        getCommunityJoinQuestions({ data: { communityId: community.id } }),
        getMyCommunityMembership({ data: { communityId: community.id } }),
      ]);
      branding = brandingResult.ok ? brandingResult.data : null;
      links = linksResult.ok ? linksResult.data : [];
      questions = questionsResult.ok ? questionsResult.data : [];
      myMembership = membershipResult.ok
        ? { status: membershipResult.data.status }
        : { status: null };
    }
    return {
      community,
      publicEvents,
      branding,
      links,
      questions,
      courses: publishedCourses,
      myMembership,
    };
  },
  head: ({ loaderData }) => ({
    meta: [{ title: `${loaderData?.community.name ?? "Community"} — The Scenes` }],
  }),
  component: PublicCommunityPage,
});

function PublicCommunityPage() {
  const { community, publicEvents, branding, links, questions, courses, myMembership } =
    Route.useLoaderData();
  const { state, currentMember, joinCommunity, leaveCommunity, dataMode } = useApp();
  const router = useRouter();
  const connected = dataMode !== "fixtures";
  const creator = getCreator(community.creatorHandle ?? "");
  const creatorName = community.creatorName ?? creator?.name;
  const creatorHandle = community.creatorHandle ?? creator?.handle;
  const creatorAvatarUrl = community.creatorAvatarUrl ?? creator?.avatarUrl;
  const creatorHeadline = community.creatorHeadline ?? creator?.headline;
  const creatorLocation = community.creatorLocation ?? creator?.location;
  const communityEvents = connected
    ? publicEvents
    : events.filter((event) => event.communitySlug === community.slug && !event.replay);
  const communityPosts = connected
    ? []
    : posts.filter((post) => post.communitySlug === community.slug);
  const { toast } = useToast();
  const posthog = usePostHog();
  const [tab, setTab] = useState("about");
  const [membershipPending, setMembershipPending] = useState(false);
  const membershipStatus = connected ? myMembership.status : null;
  const joined = connected ? membershipStatus === "active" : state.joined.includes(community.slug);
  const requestPending = connected && membershipStatus === "pending";
  const requiresRequest =
    connected && (community.privacy === "private" || community.joinPolicy === "invite");
  const screeningQuestions = connected
    ? questions.map((question) => ({
        id: question.id,
        prompt: question.prompt,
        kind: question.kind,
        options: question.options,
      }))
    : (community.screeningQuestions ?? []).map((prompt) => ({
        id: prompt,
        prompt,
        kind: "text" as const,
        options: [] as string[],
      }));
  const [showScreening, setShowScreening] = useState(false);
  const [screeningAnswers, setScreeningAnswers] = useState<string[]>(() =>
    screeningQuestions.map(() => ""),
  );
  const screeningReady = screeningQuestions.every((_, index) =>
    Boolean(screeningAnswers[index]?.trim()),
  );

  const toggleJoin = async () => {
    if (membershipPending) return;
    setMembershipPending(true);
    try {
      if (joined) {
        await leaveCommunity(community.slug);
        toast("Community left", `${community.name} was removed from your home.`);
      } else if (connected) {
        const answers: Record<string, string> = {};
        for (const question of screeningQuestions) {
          answers[question.id] = screeningAnswers[screeningQuestions.indexOf(question)] ?? "";
        }
        if (requiresRequest) {
          const result = await requestCommunityMembership({
            data: { communityId: community.id, answers, message: "" },
          });
          if (!result.ok) throw new Error(result.error.message);
          setShowScreening(false);
          setScreeningAnswers([]);
          toast("Request sent", "A moderator will review your request and you will be notified.");
        } else {
          const result = await joinCommunityWithAnswers({
            data: { communityId: community.id, answers },
          });
          if (!result.ok) throw new Error(result.error.message);
          posthog?.capture("community_joined", {
            community_slug: community.slug,
            requires_approval: result.data.active === false,
            screening_question_count: screeningQuestions.length,
          });
          setShowScreening(false);
          setScreeningAnswers([]);
          toast(
            "Welcome to the scene",
            result.data.active === false
              ? "Your request was sent. You will get access once a moderator approves it."
              : "You are a member. Your answers were sent to the moderators.",
          );
        }
        await router.invalidate();
      } else {
        await joinCommunity(community.slug);
        toast("Welcome to the scene", "Membership is saved to your account.");
      }
    } catch (error) {
      toast(
        "Membership was not changed",
        error instanceof Error ? error.message : "Please try again.",
      );
    } finally {
      setMembershipPending(false);
    }
  };

  const requestMembership = () => {
    if (joined) {
      void toggleJoin();
      return;
    }
    if (connected && !currentMember) {
      toast("Sign in to join", "Create an account or sign in, then join from here.");
      window.location.href = "/login";
      return;
    }
    if (screeningQuestions.length && !showScreening) {
      setShowScreening(true);
      return;
    }
    if (screeningQuestions.length && !screeningReady) return;
    void toggleJoin();
  };

  const share = async () => {
    const url = `${window.location.origin}/communities/${community.slug}`;
    const shareData = { title: community.name, text: community.tagline, url };
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share(shareData);
        return;
      }
      await navigator.clipboard.writeText(url);
      toast("Link copied", "Share this community anywhere.");
    } catch {
      toast("Could not share automatically", url);
    }
  };

  // The storefront reads the creator's own copy first: their About opening paragraph, then the
  // short description. Their chosen community colour tints the band, so the page feels like theirs.
  const aboutLead = (branding?.aboutBody ?? "")
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)[0];
  const storefrontKeywords = branding?.keywords?.length
    ? branding.keywords
    : (community.keywords ?? []);
  const memberTotal = community.members;
  const memberCountLabel = memberTotal
    ? `${formatCompact(memberTotal)} ${memberTotal === 1 ? "member" : "members"}`
    : "Be the first to join";
  const storefrontTint = community.brandColor
    ? { backgroundImage: `linear-gradient(180deg, ${community.brandColor}12, transparent)` }
    : {
        backgroundImage: `linear-gradient(180deg, hsl(${community.accentHue} 70% 96%), transparent)`,
      };

  return (
    <PublicShell>
      {/* The creator's storefront: their cover, their mark and their words before any ask to join. */}
      <section className="border-b border-slate-200" style={storefrontTint}>
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          {/* The cover is the creator's own wall, so nothing is written over it. Name, mark and
              tagline sit underneath, the way a community page does on the platforms people know. */}
          <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200">
            <MediaCover
              src={community.coverUrl}
              seed={community.slug}
              hue={community.accentHue}
              rounded="rounded-none"
              className="aspect-[2/1] w-full sm:aspect-[3/1]"
              label=""
            />
          </div>
          <div className="grid gap-6 py-7 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={community.privacy === "private" ? "slate" : "green"}>
                  {community.privacy === "private" ? (
                    <Lock className="h-3 w-3" />
                  ) : (
                    <Globe2 className="h-3 w-3" />
                  )}
                  {community.privacy === "private" ? "Private scene" : "Public scene"}
                </Badge>
                <a href={`/categories/${community.categorySlug}`} className="inline-flex">
                  <Badge tone="outline">{community.categorySlug.replaceAll("-", " ")}</Badge>
                </a>
              </div>
              <div className="mt-3 flex items-start gap-3.5">
                {community.iconUrl ? (
                  <img
                    src={community.iconUrl}
                    alt=""
                    width={56}
                    height={56}
                    className="mt-1 h-12 w-12 shrink-0 rounded-xl border border-slate-200 object-cover shadow-sm sm:h-14 sm:w-14"
                  />
                ) : community.logoUrl ? (
                  <img
                    src={community.logoUrl}
                    alt={`${community.name} logo`}
                    width={200}
                    height={50}
                    className="mt-1 h-9 w-auto max-w-[180px] shrink-0 rounded-lg"
                  />
                ) : null}
                <div className="min-w-0">
                  <h1 className="font-display text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                    {community.name}
                  </h1>
                  <p className="mt-1.5 max-w-2xl text-[15px] leading-6 text-slate-600 sm:text-base">
                    {community.tagline}
                  </p>
                </div>
              </div>
              <p className="mt-4 max-w-3xl text-[15px] leading-7 text-slate-700">
                {aboutLead || community.description}
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-600">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                  <Users className="h-4 w-4 text-slate-400" />
                  {memberCountLabel}
                </span>
                {communityEvents.length ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                    <CalendarDays className="h-4 w-4 text-slate-400" />
                    {communityEvents.length} upcoming
                  </span>
                ) : null}
                {storefrontKeywords.length ? (
                  <span className="inline-flex flex-wrap gap-1.5">
                    {storefrontKeywords.slice(0, 4).map((keyword) => (
                      <Badge key={keyword} tone="slate">
                        {keyword}
                      </Badge>
                    ))}
                  </span>
                ) : null}
              </div>
            </div>
            <Card className="p-4 lg:relative lg:z-10 lg:shadow-lg">
              <p className="text-[11px] font-bold tracking-[0.12em] text-slate-500 uppercase">
                {joined ? "You are inside" : "Join this scene"}
              </p>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {joined
                  ? "Open this community’s feed and calendar from your home."
                  : "Join the community, meet people with shared interests, and take part in conversations and events."}
              </p>
              <Button
                className="mt-4 w-full"
                size="lg"
                variant={joined ? "secondary" : "primary"}
                onClick={requestMembership}
                disabled={membershipPending || requestPending}
              >
                {joined ? <Check className="h-4 w-4" /> : null}
                {joined
                  ? "Joined"
                  : requestPending
                    ? "Request pending"
                    : requiresRequest
                      ? screeningQuestions.length
                        ? "Answer questions to request access"
                        : "Request to join"
                      : screeningQuestions.length
                        ? "Answer questions to join free"
                        : "Join community"}
              </Button>
              {!joined && connected && !currentMember ? (
                <p className="mt-3 text-center text-xs leading-5 text-slate-500">
                  Already a member?{" "}
                  <a href="/login" className="font-semibold text-indigo-700 hover:underline">
                    Sign in
                  </a>
                </p>
              ) : null}
              {showScreening && !joined && screeningQuestions.length ? (
                <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3">
                  <p className="text-xs font-bold text-indigo-900">Membership questions</p>
                  <p className="mt-1 text-[11px] leading-4 text-indigo-800">
                    Answer all {screeningQuestions.length}{" "}
                    {screeningQuestions.length === 1 ? "question" : "questions"} to join.{" "}
                    {connected
                      ? "Your answers are sent to the moderators."
                      : "Answers stay local to this preview and are not sent to a server."}
                  </p>
                  <div className="mt-3 space-y-2.5">
                    {screeningQuestions.map((question, index) => (
                      <label
                        key={question.id}
                        className="block text-[11px] font-semibold text-slate-700"
                      >
                        {question.prompt}
                        {question.kind === "multiple_choice" && question.options.length ? (
                          <select
                            value={screeningAnswers[index] ?? ""}
                            onChange={(event) =>
                              setScreeningAnswers((current) =>
                                current.map((value, i) =>
                                  i === index ? event.target.value : value,
                                ),
                              )
                            }
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900"
                          >
                            <option value="">Choose one</option>
                            {question.options.map((option) => (
                              <option key={option} value={option}>
                                {option}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <textarea
                            value={screeningAnswers[index] ?? ""}
                            onChange={(event) =>
                              setScreeningAnswers((current) =>
                                current.map((value, i) =>
                                  i === index ? event.target.value : value,
                                ),
                              )
                            }
                            rows={2}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900"
                          />
                        )}
                      </label>
                    ))}
                  </div>
                  <Button
                    className="mt-3 w-full"
                    size="sm"
                    onClick={requestMembership}
                    disabled={membershipPending || !screeningReady}
                  >
                    Submit and join
                  </Button>
                </div>
              ) : null}
              <Button variant="secondary" className="mt-3 w-full" onClick={() => void share()}>
                Share community
              </Button>
            </Card>
          </div>
        </div>
      </section>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="about">About</TabsTrigger>
            <TabsTrigger value="courses">Courses · {courses.length}</TabsTrigger>
            <TabsTrigger value="events">Events · {communityEvents.length}</TabsTrigger>
          </TabsList>
          <div className="mt-7 grid gap-7 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0">
              <TabsContent value="about">
                <Card className="p-5 sm:p-7">
                  <h2 className="font-display text-xl font-extrabold text-slate-900">
                    What happens inside
                  </h2>
                  <p className="mt-3 text-[15px] leading-7 text-slate-700">
                    {community.description}
                  </p>
                  <div className="mt-6 grid gap-3 sm:grid-cols-2">
                    {community.highlights.map((highlight) => (
                      <div
                        key={highlight}
                        className="flex gap-2.5 rounded-xl bg-slate-50 p-3 text-sm text-slate-700"
                      >
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        {highlight}
                      </div>
                    ))}
                  </div>
                  {!joined ? (
                    <div className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <div className="flex items-center gap-2">
                        <Lock className="h-4 w-4 text-slate-400" />
                        <h3 className="text-sm font-bold text-slate-900">What members see</h3>
                      </div>
                      <p className="mt-1 text-xs leading-5 text-slate-600">
                        {community.privacy === "private"
                          ? "This is a private community. Its conversations and member events are for members only."
                          : "Join this community to read conversations and take part in its events."}
                      </p>
                      <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                        {[
                          {
                            icon: MessagesSquare,
                            label: "Feed",
                            detail: "Conversations, questions and updates from the community",
                          },
                          {
                            icon: CalendarDays,
                            label: "Calendar",
                            detail: communityEvents.length
                              ? `${communityEvents.length} session${communityEvents.length === 1 ? "" : "s"} coming up`
                              : "Public live sessions and events",
                          },
                        ].map((item) => (
                          <div
                            key={item.label}
                            className="rounded-lg border border-slate-200 bg-white p-3"
                          >
                            <item.icon className="h-4 w-4 text-slate-400" aria-hidden="true" />
                            <p className="mt-2 text-xs font-bold text-slate-900">{item.label}</p>
                            <p className="mt-0.5 text-[11px] leading-4 text-slate-500">
                              {item.detail}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {branding?.aboutBody ? (
                    <div className="mt-8">
                      <h3 className="text-sm font-bold text-slate-900">About this community</h3>
                      <div className="mt-2 space-y-3 text-[15px] leading-7 text-slate-700">
                        {branding.aboutBody
                          .split(/\n{2,}/)
                          .map((paragraph) => paragraph.trim())
                          .filter(Boolean)
                          .map((paragraph) => (
                            <p key={paragraph.slice(0, 40)}>{paragraph}</p>
                          ))}
                      </div>
                    </div>
                  ) : null}
                  {links.length ? (
                    <div className="mt-8">
                      <h3 className="text-sm font-bold text-slate-900">Links</h3>
                      <ul className="mt-2 space-y-1.5">
                        {links.map((link) => (
                          <li key={link.id}>
                            <a
                              href={link.url}
                              target="_blank"
                              rel="noreferrer noopener"
                              className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-700 hover:underline"
                            >
                              {link.label}
                              {link.visibility === "members" ? (
                                <Badge tone="slate">Members</Badge>
                              ) : null}
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {branding?.keywords.length ? (
                    <div className="mt-8">
                      <h3 className="text-sm font-bold text-slate-900">Topics</h3>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {branding.keywords.map((keyword) => (
                          <Badge key={keyword} tone="slate">
                            {keyword}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {community.rules.length ? (
                    <div className="mt-8">
                      <h3 className="text-sm font-bold text-slate-900">Community rules</h3>
                      <ul className="mt-2 space-y-1.5">
                        {community.rules.map((rule) => (
                          <li key={rule} className="flex gap-2 text-sm leading-6 text-slate-700">
                            <Check
                              className="mt-1 h-3.5 w-3.5 shrink-0 text-emerald-600"
                              aria-hidden="true"
                            />
                            {rule}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  <div className="mt-8">
                    <h3 className="text-sm font-bold text-slate-900">Membership requirements</h3>
                    <ul className="mt-2 space-y-1.5 text-sm leading-6 text-slate-700">
                      <li className="flex gap-2">
                        <Check
                          className="mt-1 h-3.5 w-3.5 shrink-0 text-emerald-600"
                          aria-hidden="true"
                        />
                        {community.privacy === "private"
                          ? "This is a private community. Membership is by invitation from the creator."
                          : "Anyone with an account can join this community."}
                      </li>
                      {screeningQuestions.length ? (
                        <li className="flex gap-2">
                          <Check
                            className="mt-1 h-3.5 w-3.5 shrink-0 text-emerald-600"
                            aria-hidden="true"
                          />
                          Answering {screeningQuestions.length}{" "}
                          {screeningQuestions.length === 1 ? "question" : "questions"} is required
                          to join.
                        </li>
                      ) : null}
                      <li className="flex gap-2">
                        <Check
                          className="mt-1 h-3.5 w-3.5 shrink-0 text-emerald-600"
                          aria-hidden="true"
                        />
                        A free The Scenes account is required to join, comment and RSVP.
                      </li>
                    </ul>
                  </div>
                  {connected ? (
                    <p className="mt-6 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                      Open the community to read the latest conversations in the feed.
                    </p>
                  ) : (
                    <>
                      <h3 className="mt-8 text-sm font-bold text-slate-900">
                        Recent conversations
                      </h3>
                      <div className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200">
                        {communityPosts.slice(0, 3).map((post) => (
                          <div key={post.id} className="p-4">
                            <p className="text-sm font-bold text-slate-900">
                              {post.title ?? post.body}
                            </p>
                            <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-500">
                              {post.body}
                            </p>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </Card>
              </TabsContent>
              <TabsContent value="events">
                {communityEvents.length ? (
                  <div className="space-y-3">
                    {communityEvents.map((event) => (
                      <EventCard
                        key={event.id}
                        event={event}
                        rsvp={
                          connected
                            ? {
                                status: null,
                                onSelect: () => {
                                  window.location.href = `/c/${community.slug}/events/${event.id}`;
                                },
                              }
                            : undefined
                        }
                      />
                    ))}
                  </div>
                ) : (
                  <Card className="p-8 text-center">
                    <Badge tone="slate">Events</Badge>
                    <h2 className="mt-3 font-display text-xl font-extrabold text-slate-900">
                      No upcoming events yet
                    </h2>
                    <p className="mt-2 text-sm leading-6 text-slate-600">
                      This community has not scheduled a public session yet. Join to hear when one
                      is announced.
                    </p>
                  </Card>
                )}
              </TabsContent>
              <TabsContent value="courses">
                {courses.length ? (
                  <div className="space-y-3">
                    {courses.map((course) => (
                      <Card key={course.id} className="p-5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone="outline">{course.level}</Badge>
                          <Badge tone="slate">{course.hours} h</Badge>
                        </div>
                        <h3 className="mt-2 font-display text-lg font-extrabold text-slate-900">
                          {course.title}
                        </h3>
                        <p className="mt-1 text-sm leading-6 text-slate-600">{course.subtitle}</p>
                        <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-700">
                          <BookOpen className="h-4 w-4" aria-hidden="true" />
                          {course.modules.length} modules ·{" "}
                          {course.modules.reduce(
                            (total, module) => total + module.lessons.length,
                            0,
                          )}{" "}
                          lessons
                        </p>
                      </Card>
                    ))}
                    <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                      Join this community to open the classroom and start learning.
                    </p>
                  </div>
                ) : (
                  <Card className="p-8 text-center">
                    <Badge tone="slate">Courses</Badge>
                    <h2 className="mt-3 font-display text-xl font-extrabold text-slate-900">
                      No public courses yet
                    </h2>
                    <p className="mt-2 text-sm leading-6 text-slate-600">
                      This community has not published a course yet. Join to hear when one is
                      released.
                    </p>
                  </Card>
                )}
              </TabsContent>
            </div>
            <aside className="space-y-4">
              {creatorName || creatorHandle ? (
                <Card className="p-4">
                  <p className="text-[11px] font-bold tracking-[0.12em] text-slate-500 uppercase">
                    Community creator
                  </p>
                  <div className="mt-3 flex items-center gap-3">
                    <Avatar
                      name={creatorName ?? creatorHandle ?? "Creator"}
                      src={creatorAvatarUrl ?? undefined}
                      size={44}
                    />
                    <div>
                      {creatorHandle ? (
                        <a
                          href={`/creators/${creatorHandle}`}
                          className="text-sm font-bold text-slate-900 hover:text-indigo-700"
                        >
                          {creatorName ?? `@${creatorHandle}`}
                        </a>
                      ) : (
                        <span className="text-sm font-bold text-slate-900">{creatorName}</span>
                      )}
                      {creatorLocation ? (
                        <p className="text-xs text-slate-500">{creatorLocation}</p>
                      ) : null}
                    </div>
                  </div>
                  {creatorHeadline ? (
                    <p className="mt-3 text-xs leading-5 text-slate-600">{creatorHeadline}</p>
                  ) : null}
                </Card>
              ) : null}
              <Card className="p-4">
                <p className="text-[11px] font-bold tracking-[0.12em] text-slate-500 uppercase">
                  Community snapshot
                </p>
                <dl className="mt-3 space-y-3 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Languages</dt>
                    <dd className="font-semibold text-slate-900">
                      {community.languages.join(", ")}
                    </dd>
                  </div>
                </dl>
              </Card>
            </aside>
          </div>
        </Tabs>
      </div>
    </PublicShell>
  );
}
