import { useMemo, useState } from "react";
import { ArrowUpRight, GraduationCap, TrendingUp, Users } from "lucide-react";
import { Badge, Card, Chip, EmptyState, SectionHeading, buttonClass } from "@/components/ui";
import { formatCompact } from "@/lib/utils";
import { useApp } from "@/store/app-store";

type TrendFilter = "all" | "communities" | "courses";

type TrendItem = {
  id: string;
  kind: "community" | "course";
  name: string;
  categoryName: string;
  metric: number;
  metricLabel: string;
  href: string;
  badge?: string;
};

const FILTERS: ReadonlyArray<{ value: TrendFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "communities", label: "Communities" },
  { value: "courses", label: "Courses" },
];

/**
 * Honest "Trending now" discovery strip.
 *
 * Ranks the catalogue we already hold: communities by members (courses in the community as the
 * tie-break) and courses by learners. It deliberately shows only real counts from the catalogue and
 * never estimates growth, revenue or engagement the product does not measure.
 */
export function TrendingNow() {
  const { communities, courses, categories } = useApp();
  const [filter, setFilter] = useState<TrendFilter>("all");

  const trends = useMemo(() => {
    const courseCountByCommunity = new Map<string, number>();
    for (const course of courses) {
      courseCountByCommunity.set(
        course.communitySlug,
        (courseCountByCommunity.get(course.communitySlug) ?? 0) + 1,
      );
    }
    const categoryLabel = (slug: string) =>
      categories.find((category) => category.slug === slug)?.name ?? slug.replaceAll("-", " ");

    const communityItems: TrendItem[] = [...communities]
      .sort(
        (a, b) =>
          b.members - a.members ||
          (courseCountByCommunity.get(b.slug) ?? 0) - (courseCountByCommunity.get(a.slug) ?? 0) ||
          a.name.localeCompare(b.name),
      )
      .slice(0, 6)
      .map((community, index) => ({
        id: `community-${community.id}`,
        kind: "community",
        name: community.name,
        categoryName: categoryLabel(community.categorySlug),
        metric: community.members,
        metricLabel: "members",
        href: `/communities/${community.slug}`,
        badge: index === 0 ? "Most members" : undefined,
      }));

    const courseItems: TrendItem[] = [...courses]
      .filter((course) => course.status === "published")
      .sort(
        (a, b) => b.students - a.students || b.rating - a.rating || a.title.localeCompare(b.title),
      )
      .slice(0, 6)
      .map((course, index) => ({
        id: `course-${course.id}`,
        kind: "course",
        name: course.title,
        categoryName: categoryLabel(course.categorySlug),
        metric: course.students,
        metricLabel: "learners",
        href: `/c/${course.communitySlug}/classroom/${course.slug}`,
        badge: index === 0 ? "Most learners" : undefined,
      }));

    return { communityItems, courseItems };
  }, [communities, courses, categories]);

  const visible =
    filter === "all"
      ? [...trends.communityItems, ...trends.courseItems]
      : filter === "communities"
        ? trends.communityItems
        : trends.courseItems;

  const catalogueSize = communities.length + courses.length;

  return (
    <section className="border-b border-slate-200 bg-slate-50">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
        <SectionHeading
          eyebrow="Activity"
          title="Trending now"
          description="Ranked by the activity we can see today — members in each community and learners on each course. No estimated growth or revenue."
          action={
            <a href="/categories" className={buttonClass("secondary", "sm")}>
              Browse categories
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          }
        />

        <div className="mt-5 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {FILTERS.map((option) => (
            <Chip
              key={option.value}
              active={filter === option.value}
              onClick={() => setFilter(option.value)}
            >
              {option.label}
            </Chip>
          ))}
        </div>

        {visible.length ? (
          <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((item, index) => (
              <Card
                as="li"
                key={item.id}
                className="group flex flex-col gap-3 p-4 transition-colors hover:border-slate-300"
              >
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
                    {item.kind === "community" ? (
                      <Users className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <GraduationCap className="h-4 w-4" aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-slate-400 tabular-nums">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="truncate text-[11px] font-semibold tracking-[0.08em] text-slate-500 uppercase">
                        {item.categoryName}
                      </span>
                    </div>
                    <a href={item.href} className="mt-1 block">
                      <h3 className="line-clamp-2 font-display text-[15px] font-bold tracking-tight text-slate-900 group-hover:text-indigo-700">
                        {item.name}
                      </h3>
                    </a>
                  </div>
                </div>
                <div className="mt-auto flex items-center justify-between gap-3 pt-1">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                    {item.kind === "community" ? (
                      <Users className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    ) : (
                      <GraduationCap className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    )}
                    {formatCompact(item.metric)} {item.metricLabel}
                  </span>
                  {item.badge ? <Badge tone="clay">{item.badge}</Badge> : null}
                </div>
              </Card>
            ))}
          </ol>
        ) : (
          <EmptyState
            className="mt-6"
            type={catalogueSize ? "filtered" : "empty"}
            icon={<TrendingUp className="h-5 w-5" />}
            title={
              catalogueSize
                ? `No ${filter === "courses" ? "courses" : "communities"} to rank yet`
                : "Nothing to rank yet"
            }
            description={
              catalogueSize
                ? "Switch back to All to see every community and course we can rank."
                : "As communities and courses are published, the ones with the most real activity appear here."
            }
            action={
              catalogueSize ? (
                <button
                  type="button"
                  className={buttonClass("secondary", "md")}
                  onClick={() => setFilter("all")}
                >
                  Show all
                </button>
              ) : undefined
            }
          />
        )}
      </div>
    </section>
  );
}
