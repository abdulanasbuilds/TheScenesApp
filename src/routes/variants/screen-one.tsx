/* Hallmark · landing variant: Screen One · same design system as `/` (indigo-700 stage, clay CTAs, Inter Tight, slate body, card/section rhythm) · different composition: full-bleed Atmos stage, separated search plate, 3-step primer, two-room chooser */
import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Globe2,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
} from "lucide-react";
import { CommunityCard, CourseCard } from "@/components/domain/cards";
import { PublicShell } from "@/components/layout/public-shell";
import { Badge, Card, EmptyState, Eyebrow, buttonClass } from "@/components/ui";
import { useApp } from "@/store/app-store";
import { formatCompact } from "@/lib/utils";

export const Route = createFileRoute("/variants/screen-one")({
  head: () => ({
    meta: [
      { title: "The Scenes — Learn practical skills with people doing the work" },
      {
        name: "description",
        content:
          "Discover focused communities, practical courses and working creators. Learn, participate and build in public on The Scenes.",
      },
    ],
  }),
  component: ScreenOne,
});

const trustNotes = [
  [CheckCircle2, "Free to get started"],
  [ShieldCheck, "Your learning, in one place"],
  [Globe2, "Built for curious people everywhere"],
] as const;

const capabilityStrip = [
  [Users, "Focused communities", "Learn together"],
  [BookOpen, "Practical classrooms", "Learn in sequence"],
  [TrendingUp, "Saved progress", "Pick up anytime"],
  [Sparkles, "Creator tools", "Teach and grow"],
] as const;

const roomPrimer = [
  {
    title: "Communities with a purpose",
    detail:
      "Give a skill a clear home with a name, tagline and category, so the right people can find it.",
  },
  {
    title: "Classrooms in a deliberate order",
    detail:
      "Group lessons into modules and attach resources so every learner has one obvious next step.",
  },
  {
    title: "Progress that is saved",
    detail: "Learners enrol, finish lessons and return to exactly where they stopped.",
  },
] as const;

const platformFacts = [
  {
    title: "A creator workspace that publishes",
    detail: "Draft your community and course, review it, then publish when it is ready.",
  },
  {
    title: "Discovery that fills as you publish",
    detail: "Search and category pages show real communities and courses the moment they go live.",
  },
  {
    title: "Accounts with real boundaries",
    detail: "Verified sign-in, private by default, and clear control over what is public.",
  },
] as const;

const creatorAbilities = [
  "Create a community with a name, tagline and category",
  "Build a course from modules, lessons and resources",
  "Review it, then publish when it is ready",
  "See it appear in public discovery immediately",
] as const;

function ScreenOne() {
  const { categories, communities, courses } = useApp();
  const featured = communities.filter((community) => community.featured);
  // Connected catalogues have no separate "featured" flag yet, so every published community is
  // eligible. Never leave the homepage empty when real communities exist.
  const featuredCommunities = (featured.length ? featured : communities).slice(0, 3);
  const featuredCourses = courses.slice(0, 3);
  const activeCategories = categories.filter((category) => category.communityCount > 0);
  const primerCategories = activeCategories.length ? activeCategories : categories;
  const nextRoom = communities[0] ?? null;

  return (
    <PublicShell>
      {/* Stage — the whole first screen lives on the indigo brand field, right-hand rail included. */}
      <section className="bg-indigo-700 text-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[1.02fr_0.98fr] lg:items-center lg:gap-16 lg:px-8 lg:py-24">
          <div>
            <Badge className="bg-white/12 text-indigo-50 ring-1 ring-white/20">
              Built in Africa · open to the world
            </Badge>
            <h1 className="mt-5 max-w-3xl font-display text-[2.65rem] leading-[0.98] font-extrabold tracking-[-0.045em] text-balance sm:text-6xl lg:text-[4rem]">
              What you know can take someone further.
            </h1>
            <p className="mt-6 max-w-2xl text-base leading-7 text-indigo-100 sm:text-xl sm:leading-8">
              Create a home for what you know. Bring people together around a skill, share lessons
              that move them forward, and keep the conversation going.
            </p>

            {/* Search plate — separated from the CTAs so the next action always reads as one decision. */}
            <form action="/search" method="get" className="mt-8 max-w-xl" role="search">
              <label htmlFor="screen-one-search" className="sr-only">
                Search communities and courses
              </label>
              <div className="flex flex-col gap-2 rounded-xl bg-white p-2 shadow-[var(--shadow-soft)] sm:flex-row">
                <div className="flex min-w-0 flex-1 items-center gap-2 px-2">
                  <Search className="h-4 w-4 shrink-0 text-slate-400" />
                  <input
                    id="screen-one-search"
                    name="q"
                    type="search"
                    placeholder="What do you want to learn?"
                    className="h-11 min-w-0 flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                  />
                </div>
                <button type="submit" className={buttonClass("clay", "md", "h-11 sm:px-5")}>
                  Explore The Scenes <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </form>

            <div className="mt-5 flex flex-wrap gap-3">
              <a href="/register" className={buttonClass("clay", "lg")}>
                Get started free <ArrowRight className="h-4 w-4" />
              </a>
              <a
                href="/explore"
                className="inline-flex h-11 items-center rounded-full border border-white/30 px-5 text-sm font-semibold text-white hover:bg-white/10"
              >
                Explore communities
              </a>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-indigo-100">
              {trustNotes.map(([Icon, label]) => (
                <span key={label} className="inline-flex items-center gap-1.5">
                  <Icon className="h-4 w-4" /> {label}
                </span>
              ))}
            </div>
          </div>

          {/* Room index — the live catalogue becomes the first piece of product on the page. */}
          <div className="rounded-2xl border border-white/15 bg-indigo-800/60 p-3 shadow-[var(--shadow-elevated)] sm:p-5">
            <div className="flex items-center justify-between gap-4 px-1 pb-4">
              <div>
                <p className="text-[11px] font-bold tracking-[0.16em] text-indigo-200 uppercase">
                  Your first scene starts here
                </p>
                <p className="mt-1 text-sm font-semibold text-white">
                  Bring your people and lessons together
                </p>
              </div>
              <Badge className="bg-emerald-400/15 text-emerald-100 ring-1 ring-emerald-300/30">
                <span
                  className="mr-1.5 inline-block h-2 w-2 rounded-full bg-current align-middle"
                  aria-hidden="true"
                />
                Start here
              </Badge>
            </div>
            <div className="overflow-hidden rounded-xl bg-white text-slate-900">
              <div className="grid grid-cols-[1.7fr_0.65fr] border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-[10px] font-bold tracking-[0.12em] text-slate-500 uppercase">
                <span>Community</span>
                <span className="text-right">Members</span>
              </div>
              {communities.length ? (
                communities.slice(0, 4).map((community) => (
                  <a
                    key={community.id}
                    href={`/communities/${community.slug}`}
                    className="grid grid-cols-[1.7fr_0.65fr] items-center gap-2 border-b border-slate-100 px-4 py-3 text-xs last:border-0 hover:bg-slate-50"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: `hsl(${community.accentHue} 54% 45%)` }}
                        aria-hidden="true"
                      />
                      <span className="truncate font-semibold">{community.name}</span>
                    </span>
                    <span className="text-right font-semibold text-slate-700 tabular-nums">
                      {community.members > 0 ? formatCompact(community.members) : "New"}
                    </span>
                  </a>
                ))
              ) : (
                <div className="px-4 py-5 text-xs leading-5 text-slate-600">
                  <p className="font-semibold text-slate-900">
                    A new space starts with one person.
                  </p>
                  <p className="mt-1">
                    Be the first to bring your people together around something worth learning.
                  </p>
                </div>
              )}
              <div className="border-t border-slate-200 px-4 py-3">
                <p className="text-[10px] font-bold tracking-[0.12em] text-slate-500 uppercase">
                  Open subjects
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {primerCategories.map((category) => (
                    <a
                      key={category.id}
                      href={`/categories/${category.slug}`}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                    >
                      <span
                        className="inline-block h-2 w-2 rounded-full"
                        style={{ backgroundColor: `hsl(${category.hue} 52% 44%)` }}
                        aria-hidden="true"
                      />
                      {category.name}
                    </a>
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-3 rounded-xl border border-white/10 bg-indigo-950/20 px-4 py-4">
              <p className="text-sm font-semibold text-white">Your idea belongs here.</p>
              <p className="mt-1 text-xs leading-5 text-indigo-100">
                Start with a community. Add your first course when you are ready.
              </p>
              <a
                href="/register?role=creator"
                className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-white underline decoration-white/50 underline-offset-4"
              >
                Build your first scene <ArrowRight className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Capability strip — unchanged from the canonical landing. */}
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <p className="text-center text-xs font-semibold tracking-wide text-slate-500 uppercase">
            Built for people who want to do more than watch
          </p>
          <div className="mt-5 grid grid-cols-2 gap-y-5 sm:grid-cols-4">
            {capabilityStrip.map(([Icon, title, description]) => (
              <div key={title} className="flex items-center gap-3 px-2 sm:justify-center">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
                  <Icon className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-sm font-bold text-slate-900">{title}</span>
                  <span className="hidden text-xs text-slate-500 sm:block">{description}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Primer — the first three things a new learner does, numbered beside a live category index. */}
      <section className="border-b border-slate-200 bg-slate-50">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="max-w-2xl">
            <Eyebrow>What you get inside</Eyebrow>
            <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              A working home for what you teach.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base sm:leading-7">
              No mock-ups and no invented numbers. These are the parts of The Scenes that are live
              today.
            </p>
          </div>
          <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-start lg:gap-12">
            <ol className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              {roomPrimer.map((item, index) => (
                <li
                  key={item.title}
                  className="grid grid-cols-[2rem_1fr] gap-3 border-b border-slate-100 px-5 py-5 last:border-0 sm:grid-cols-[2.5rem_1fr] sm:gap-5 sm:px-6 sm:py-6"
                >
                  <span className="font-mono text-xs font-semibold text-indigo-700 tabular-nums">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 sm:text-base">{item.title}</p>
                    <p className="mt-1 text-sm leading-6 text-slate-600">{item.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-4 py-3 sm:px-5">
                <p className="text-[10px] font-bold tracking-[0.14em] text-slate-500 uppercase">
                  Broad outside, structured inside
                </p>
                <a
                  href="/explore"
                  className="shrink-0 text-xs font-bold whitespace-nowrap text-indigo-700 hover:text-indigo-900"
                >
                  Browse every category
                </a>
              </div>
              <div className="grid grid-cols-[1fr_auto] border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-[10px] font-bold tracking-[0.12em] text-slate-500 uppercase sm:px-5">
                <span>Category</span>
                <span>Scenes</span>
              </div>
              {categories.length ? (
                categories.map((category) => (
                  <a
                    key={category.id}
                    href={`/categories/${category.slug}`}
                    className="grid grid-cols-[1fr_auto] items-center gap-4 border-b border-slate-100 px-4 py-3.5 last:border-0 hover:bg-slate-50 sm:px-5"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span
                        className="h-3 w-3 shrink-0 rounded-sm"
                        style={{ backgroundColor: `hsl(${category.hue} 52% 44%)` }}
                        aria-hidden="true"
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-bold text-slate-900">
                          {category.name}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-slate-500">
                          {category.blurb}
                        </span>
                      </span>
                    </span>
                    <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
                      {category.communityCount}
                    </span>
                  </a>
                ))
              ) : (
                <div className="px-4 py-6 text-xs leading-5 text-slate-600 sm:px-5">
                  <p className="text-sm font-semibold text-slate-900">
                    No categories are open yet.
                  </p>
                  <p className="mt-1">
                    Categories appear here as soon as communities are published under them.
                  </p>
                </div>
              )}
            </div>
          </div>
          <div className="mt-10 border-t border-slate-200 pt-10">
            <div className="grid gap-6 sm:grid-cols-3">
              {platformFacts.map((fact) => (
                <div key={fact.title}>
                  <p className="text-sm font-bold text-slate-900">{fact.title}</p>
                  <p className="mt-1.5 text-sm leading-6 text-slate-600">{fact.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Next room — a single deliberate open door before the catalogue. */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-[0.42fr_0.58fr] lg:items-center lg:gap-16">
          <div>
            <Eyebrow>Choose your next room</Eyebrow>
            <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              Useful knowledge gets better in company.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base sm:leading-7">
              Browse communities by craft, meet the people teaching inside them and start with one
              concrete lesson.
            </p>
            <a href="/explore" className={buttonClass("primary", "lg", "mt-7")}>
              Explore The Scenes <ArrowRight className="h-4 w-4" />
            </a>
          </div>
          {nextRoom ? (
            <CommunityCard community={nextRoom} />
          ) : (
            <EmptyState
              icon={<Users className="h-5 w-5" />}
              title="No communities yet"
              description="There are no public communities yet. Create the first one and give people a place to learn together."
              action={
                <a href="/register?role=creator" className={buttonClass("primary", "md")}>
                  Create the first community <ArrowRight className="h-4 w-4" />
                </a>
              }
            />
          )}
        </div>
      </section>

      {/* Communities — the catalogue, unchanged in behaviour. */}
      <section className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <Eyebrow>Find your room</Eyebrow>
              <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                Communities with a point of view.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base sm:leading-7">
                Not another endless feed. Each scene has a clear purpose, working practitioners and
                a structured path from question to action.
              </p>
            </div>
            <a href="/explore" className={buttonClass("secondary", "md")}>
              Explore all <ArrowRight className="h-4 w-4" />
            </a>
          </div>
          <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {featuredCommunities.length ? (
              featuredCommunities.map((community) => (
                <CommunityCard key={community.id} community={community} />
              ))
            ) : (
              <EmptyState
                className="col-span-full"
                icon={<Users className="h-5 w-5" />}
                title="No communities yet"
                description="There are no public communities yet. Create the first one and give people a place to learn together."
                action={
                  <a href="/register?role=creator" className={buttonClass("primary", "md")}>
                    Create the first community <ArrowRight className="h-4 w-4" />
                  </a>
                }
              />
            )}
          </div>
        </div>
      </section>

      {/* Courses — the classroom shelf. */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <Eyebrow>Learn by making</Eyebrow>
            <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              Short courses. Clear outcomes.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base sm:leading-7">
              Every course belongs to a living community, so the lesson does not end when the video
              does.
            </p>
          </div>
          <a
            href="/my-learning"
            className="text-sm font-bold text-indigo-700 hover:text-indigo-900"
          >
            See the classroom
          </a>
        </div>
        <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {featuredCourses.length ? (
            featuredCourses.map((course) => <CourseCard key={course.id} course={course} />)
          ) : (
            <EmptyState
              className="col-span-full"
              icon={<BookOpen className="h-5 w-5" />}
              title="No courses yet"
              description="No courses have been published yet. Create your first course and make your knowledge easier to follow."
              action={
                <a href="/register?role=creator" className={buttonClass("primary", "md")}>
                  Create the first course <ArrowRight className="h-4 w-4" />
                </a>
              }
            />
          )}
        </div>
      </section>

      {/* Creator board. */}
      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 sm:pb-20 lg:px-8">
        <Card className="overflow-hidden border-0 bg-slate-950 text-white">
          <div className="grid lg:grid-cols-[1.08fr_0.92fr]">
            <div className="p-7 sm:p-10 lg:p-14">
              <Badge className="bg-clay-600 text-white">For creators and organisations</Badge>
              <h2 className="mt-5 max-w-xl font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
                Turn what you know into a place people return to.
              </h2>
              <p className="mt-4 max-w-xl text-base leading-7 text-slate-300">
                Bring your audience together, organise what you teach and give every learner a clear
                next step, all in one welcoming space.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <a href="/register?role=creator" className={buttonClass("clay", "lg")}>
                  Start your scene <ArrowRight className="h-4 w-4" />
                </a>
                <a
                  href="/dashboard/creator"
                  className={buttonClass(
                    "secondary",
                    "lg",
                    "border-slate-700 bg-transparent text-white hover:border-slate-500 hover:bg-slate-900",
                  )}
                >
                  Explore the product
                </a>
              </div>
            </div>
            <div className="flex flex-col justify-center gap-4 border-t border-slate-800 p-7 sm:p-10 lg:border-t-0 lg:border-l">
              <p className="text-[11px] font-bold tracking-[0.16em] text-indigo-300 uppercase">
                What you can do today
              </p>
              <ul className="space-y-3 text-sm leading-6 text-slate-200">
                {creatorAbilities.map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs leading-5 text-slate-400">
                No placeholder learners, invented analytics or payment setup on your page.
              </p>
            </div>
          </div>
        </Card>
      </section>
    </PublicShell>
  );
}
