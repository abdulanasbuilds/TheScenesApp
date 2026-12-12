import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowRight, Grid2X2, List, Search, SlidersHorizontal, X } from "lucide-react";
import { CommunityCard, CommunityRow } from "@/components/domain/cards";
import { PublicShell } from "@/components/layout/public-shell";
import { Button, Card, Chip, EmptyState, Select } from "@/components/ui";
import { TrendingNow } from "@/features/discovery/trending";
import { cn } from "@/lib/utils";
import { useApp } from "@/store/app-store";

type ExploreSearch = {
  q: string;
  category: string;
  sort: string;
};

export const Route = createFileRoute("/explore")({
  validateSearch: (search: Record<string, unknown>): ExploreSearch => ({
    q: typeof search.q === "string" ? search.q : "",
    category: typeof search.category === "string" ? search.category : "all",
    sort: typeof search.sort === "string" ? search.sort : "featured",
  }),
  head: () => ({
    meta: [
      { title: "Explore communities — The Scenes" },
      {
        name: "description",
        content: "Search and filter focused learning communities on The Scenes.",
      },
    ],
  }),
  component: ExplorePage,
});

function ExplorePage() {
  const { categories, communities } = useApp();
  const search = Route.useSearch();
  const [query, setQuery] = useState(search.q);
  const [category, setCategory] = useState(search.category);
  const [sort, setSort] = useState(search.sort);
  const [view, setView] = useState<"grid" | "rows">("grid");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const result = communities.filter((community) => {
      const creatorText =
        `${community.creatorName ?? ""} ${community.creatorHandle ?? ""}`.replaceAll("-", " ");
      const matchesQuery =
        !normalized ||
        `${community.name} ${community.tagline} ${community.description} ${creatorText}`
          .toLowerCase()
          .includes(normalized);
      const matchesCategory = category === "all" || community.categorySlug === category;
      return matchesQuery && matchesCategory;
    });

    return [...result].sort((a, b) => {
      if (sort === "members") return b.members - a.members;
      if (sort === "rating") return b.rating - a.rating;
      if (sort === "newest") {
        const time = (value: string) => {
          const parsed = new Date(value).getTime();
          return Number.isFinite(parsed) ? parsed : 0;
        };
        return time(b.founded) - time(a.founded);
      }
      return Number(Boolean(b.featured)) - Number(Boolean(a.featured)) || b.members - a.members;
    });
  }, [communities, query, category, sort]);

  const clearFilters = () => {
    setQuery("");
    setCategory("all");
    setSort("featured");
  };
  const activeFilterCount = Number(category !== "all");

  return (
    <PublicShell active="/explore">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
          <p className="text-[11px] font-bold tracking-[0.16em] text-indigo-700 uppercase">
            Discovery
          </p>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                Find your people. Learn the thing.
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base">
                Search focused communities by craft, outcome or the kind of work happening inside.
              </p>
            </div>
            <a
              href="/register?role=creator"
              className="text-sm font-bold text-indigo-700 hover:text-indigo-900"
            >
              Create the first scene
            </a>
          </div>
          <div className="mt-7 flex max-w-3xl items-center gap-2 rounded-xl border border-slate-300 bg-white p-2 shadow-sm focus-within:border-indigo-600 focus-within:ring-2 focus-within:ring-indigo-600/15">
            <Search className="ml-2 h-5 w-5 shrink-0 text-slate-400" />
            <label htmlFor="explore-search" className="sr-only">
              Search communities
            </label>
            <input
              id="explore-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Try “automation” or “design”"
              className="h-11 min-w-0 flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>
          {/* Categories wrap instead of scrolling sideways: a chip half off-screen reads as a broken
              row on a phone, and the whole list is short enough to show. */}
          <div className="mt-5 flex flex-wrap gap-2">
            <Chip active={category === "all"} onClick={() => setCategory("all")}>
              All scenes
            </Chip>
            {categories.map((item) => (
              <Chip
                key={item.id}
                active={category === item.slug}
                onClick={() => setCategory(item.slug)}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current opacity-60" /> {item.name}
              </Chip>
            ))}
          </div>
          {category !== "all" ? (
            <a
              href={`/categories/${category}`}
              className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:text-indigo-900"
            >
              Open the {categories.find((item) => item.slug === category)?.name} category page
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
          ) : null}
        </div>
      </section>

      <TrendingNow />

      <section className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
          <div className="mr-auto">
            <p className="text-sm font-bold text-slate-900">
              {filtered.length} {filtered.length === 1 ? "community" : "communities"}
            </p>
            <p className="text-xs text-slate-500">
              {query
                ? `Matching “${query}”`
                : "Browse spaces built around skills, interests and real work."}
            </p>
          </div>
          <Button
            variant={activeFilterCount ? "soft" : "secondary"}
            size="sm"
            onClick={() => setFiltersOpen((value) => !value)}
            aria-expanded={filtersOpen}
          >
            <SlidersHorizontal className="h-4 w-4" /> Filters
            {activeFilterCount ? (
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-indigo-700 text-[9px] text-white">
                {activeFilterCount}
              </span>
            ) : null}
          </Button>
          <Select
            value={sort}
            onChange={(event) => setSort(event.target.value)}
            className="w-40 border-0 bg-slate-50"
          >
            <option value="featured">Featured</option>
            <option value="members">Most members</option>
            <option value="rating">Highest rated</option>
            <option value="newest">Newest</option>
          </Select>
          <div
            className="flex rounded-lg border border-slate-200 bg-slate-50 p-1"
            aria-label="Result view"
          >
            <button
              type="button"
              onClick={() => setView("grid")}
              className={cn(
                "flex h-7 w-8 items-center justify-center rounded-md",
                view === "grid" ? "bg-white text-slate-900 shadow-sm" : "text-slate-400",
              )}
              aria-label="Grid view"
              aria-pressed={view === "grid"}
            >
              <Grid2X2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setView("rows")}
              className={cn(
                "flex h-7 w-8 items-center justify-center rounded-md",
                view === "rows" ? "bg-white text-slate-900 shadow-sm" : "text-slate-400",
              )}
              aria-label="Table view"
              aria-pressed={view === "rows"}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>

        {filtersOpen ? (
          <Card className="mt-3 grid gap-4 p-4 sm:grid-cols-[1fr_auto] sm:items-end">
            <div>
              <label htmlFor="category-filter" className="text-xs font-bold text-slate-700">
                Category
              </label>
              <Select
                id="category-filter"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                className="mt-1.5"
              >
                <option value="all">All categories</option>
                {categories.map((item) => (
                  <option key={item.id} value={item.slug}>
                    {item.name}
                  </option>
                ))}
              </Select>
            </div>
            <Button variant="ghost" size="md" onClick={clearFilters}>
              Clear all
            </Button>
          </Card>
        ) : null}

        {filtered.length ? (
          view === "grid" ? (
            <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {filtered.map((community) => (
                <CommunityCard key={community.id} community={community} />
              ))}
            </div>
          ) : (
            <Card className="mt-6 overflow-x-auto">
              <div className="grid min-w-[560px] grid-cols-[2fr_1fr] gap-4 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-[10px] font-bold tracking-[0.12em] text-slate-500 uppercase">
                <span>Community</span>
                <span>Creator</span>
              </div>
              {filtered.map((community) => (
                <CommunityRow key={community.id} community={community} />
              ))}
            </Card>
          )
        ) : (
          <EmptyState
            className="mt-6"
            type="filtered"
            icon={<Search className="h-5 w-5" />}
            title={communities.length ? "No scenes match those filters" : "Start the first scene"}
            description={
              communities.length
                ? "Try a different topic or clear your search. New communities will appear here as creators publish them."
                : "The best communities begin with a person who cares enough to bring people together. Create the first one."
            }
            helperText={
              communities.length
                ? "Clearing the filters shows every scene again."
                : "Your community will appear here after you publish it."
            }
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="secondary" onClick={clearFilters}>
                  Clear filters
                </Button>
                <a
                  href="/register?role=creator"
                  className="inline-flex h-9 items-center rounded-full bg-indigo-700 px-4 text-xs font-bold text-white hover:bg-indigo-800"
                >
                  Create the first community
                </a>
              </div>
            }
          />
        )}
      </section>
    </PublicShell>
  );
}
