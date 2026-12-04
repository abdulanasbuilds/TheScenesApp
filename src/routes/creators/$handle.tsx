import { createFileRoute, notFound } from "@tanstack/react-router";
import { useState } from "react";
import { MapPin, MessageSquare } from "lucide-react";
import { CommunityCard, CourseCard } from "@/components/domain/cards";
import { PublicShell } from "@/components/layout/public-shell";
import {
  Avatar,
  Badge,
  Button,
  Card,
  FeatureTeaserModal,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  buttonClass,
} from "@/components/ui";
import { loadCatalogForRoute } from "@/features/learning/catalog-loader";
import { useApp } from "@/store/app-store";

/**
 * Public creator profile.
 *
 * Everything shown here is derived from the published catalogue: a creator exists because at
 * least one of their courses is visible. There is no fabricated follower count, rating or
 * biography. When a field has not been filled in by the creator it is simply omitted.
 */
export const Route = createFileRoute("/creators/$handle")({
  loader: async ({ params }) => {
    const catalog = await loadCatalogForRoute();
    const creatorCourses = catalog.courses.filter(
      (course) => course.instructorHandle === params.handle,
    );
    if (!creatorCourses.length) throw notFound();
    const first = creatorCourses[0];
    return {
      handle: params.handle,
      name: first.instructorName ?? params.handle,
      headline: first.instructorHeadline ?? "",
      location: first.instructorLocation ?? "",
      bio: first.instructorBio ?? "",
      avatarUrl: first.instructorAvatarUrl ?? null,
    };
  },
  head: ({ loaderData }) => ({
    meta: [{ title: `${loaderData?.name ?? "Creator"} — The Scenes` }],
  }),
  component: CreatorProfilePage,
});

function CreatorProfilePage() {
  const creator = Route.useLoaderData();
  const { communities, courses } = useApp();
  const [tab, setTab] = useState("overview");
  const [messageTeaserOpen, setMessageTeaserOpen] = useState(false);

  const creatorCourses = courses.filter((course) => course.instructorHandle === creator.handle);
  const creatorCommunitySlugs = new Set(creatorCourses.map((course) => course.communitySlug));
  const creatorCommunities = communities.filter((community) =>
    creatorCommunitySlugs.has(community.slug),
  );
  const firstName = creator.name.split(" ")[0] || creator.name;

  return (
    <PublicShell>
      <section className="border-b border-slate-200 bg-white">
        <div className="h-32 bg-indigo-700 sm:h-44" />
        <div className="mx-auto max-w-6xl px-4 pb-7 sm:px-6 lg:px-8">
          <div className="-mt-12 flex flex-col gap-5 sm:-mt-14 sm:flex-row sm:items-end">
            <Avatar
              name={creator.name}
              src={creator.avatarUrl ?? undefined}
              size={112}
              className="ring-4 ring-white"
            />
            <div className="min-w-0 flex-1 sm:pb-1">
              <h1 className="font-display text-3xl font-extrabold tracking-tight text-slate-950">
                {creator.name}
              </h1>
              <p className="mt-1 text-sm font-medium text-slate-500">@{creator.handle}</p>
            </div>
            <Button variant="secondary" onClick={() => setMessageTeaserOpen(true)}>
              <MessageSquare className="h-4 w-4" /> Message
            </Button>
          </div>
          {creator.headline ? (
            <p className="mt-5 max-w-3xl text-base leading-7 text-slate-700">{creator.headline}</p>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-500">
            {creator.location ? (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-4 w-4" /> {creator.location}
              </span>
            ) : null}
            <span>
              {creatorCommunities.length}{" "}
              {creatorCommunities.length === 1 ? "community" : "communities"}
            </span>
            <span>
              {creatorCourses.length} {creatorCourses.length === 1 ? "course" : "courses"}
            </span>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="communities">Communities</TabsTrigger>
            <TabsTrigger value="courses">Courses</TabsTrigger>
            <TabsTrigger value="products">Products</TabsTrigger>
          </TabsList>
          <div className="mt-7">
            <TabsContent value="overview">
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
                <Card className="p-5 sm:p-7">
                  <h2 className="font-display text-xl font-extrabold text-slate-900">
                    About {firstName}
                  </h2>
                  <p className="mt-3 text-[15px] leading-7 text-slate-700">
                    {creator.bio ||
                      `${firstName} teaches on The Scenes and has published learning experiences below.`}
                  </p>
                </Card>
                <div className="space-y-4">
                  <Card className="p-4">
                    <h2 className="text-xs font-bold tracking-[0.12em] text-slate-500 uppercase">
                      Teaching on The Scenes
                    </h2>
                    <p className="mt-3 text-sm leading-6 text-slate-600">
                      Follow the courses below to learn with {firstName}. Ratings and learner counts
                      appear once learners have taken part.
                    </p>
                  </Card>
                  <Card className="p-4">
                    <h2 className="text-sm font-bold text-slate-900">What to expect</h2>
                    <p className="mt-2 text-xs leading-5 text-slate-600">
                      Specific examples, real constraints and work you can apply immediately. No
                      income promises or fabricated outcomes.
                    </p>
                  </Card>
                </div>
              </div>
            </TabsContent>
            <TabsContent value="communities">
              {creatorCommunities.length ? (
                <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {creatorCommunities.map((community) => (
                    <CommunityCard key={community.id} community={community} />
                  ))}
                </div>
              ) : (
                <Card className="p-10 text-center">
                  <p className="font-display text-lg font-bold text-slate-900">
                    No public communities yet
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    {firstName} has not published a community to discovery yet.
                  </p>
                </Card>
              )}
            </TabsContent>
            <TabsContent value="courses">
              {creatorCourses.length ? (
                <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {creatorCourses.map((course) => (
                    <CourseCard key={course.id} course={course} />
                  ))}
                </div>
              ) : (
                <Card className="p-10 text-center">
                  <p className="font-display text-lg font-bold text-slate-900">No courses yet</p>
                  <p className="mt-1 text-sm text-slate-500">
                    {firstName} has not published a course to discovery yet.
                  </p>
                </Card>
              )}
            </TabsContent>
            <TabsContent value="products">
              <Card className="p-10 text-center">
                <Badge tone="indigo">Not available yet</Badge>
                <p className="mt-3 font-display text-lg font-bold text-slate-900">
                  Marketplace products are not available yet
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  Purchases, receipts and creator payouts are not available yet.
                </p>
                <a href="/marketplace" className={buttonClass("secondary", "md", "mt-5")}>
                  See what is planned
                </a>
              </Card>
            </TabsContent>
          </div>
        </Tabs>
      </div>

      <FeatureTeaserModal
        open={messageTeaserOpen}
        onOpenChange={setMessageTeaserOpen}
        feature="Direct messaging"
        title="Direct messaging is coming soon"
        description={`Messaging ${creator.name} is not connected yet.`}
        points={[
          "Messages need inboxes, abuse controls and notification delivery before they can go live.",
          "No message is sent, stored or emailed when you open this.",
        ]}
      />
    </PublicShell>
  );
}
