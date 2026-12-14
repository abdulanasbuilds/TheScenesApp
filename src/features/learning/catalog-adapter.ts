import type { Category, Community, Course, Lesson } from "../../data/types";
import type { LessonBlock } from "../../lib/rich-text";
import type { ConnectedCatalog, PublicCommunity } from "./contracts";

/** Split a community's rules text (one rule per line) into the list the public page renders. */
export function splitRules(rules: string | undefined): string[] {
  return (rules ?? "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/**
 * Adapt the direct-link public community payload into the `Community` shape the storefront renders.
 * Member counts and engagement numbers are honestly zero: this read carries no such data.
 */
export function publicCommunityToCommunity(
  source: NonNullable<PublicCommunity["community"]>,
): Community {
  return {
    id: source.id,
    slug: source.slug,
    name: source.name,
    tagline: source.tagline,
    description: source.description,
    categorySlug: source.categorySlug,
    members: 0,
    online: 0,
    postsPerWeek: 0,
    rating: 0,
    reviews: 0,
    pricing: { type: "free" },
    privacy: source.privacy,
    joinPolicy: source.joinPolicy,
    languages: source.languages,
    founded: source.publishedAt ?? "",
    rules: splitRules(source.rules),
    highlights: [],
    accentHue: source.accentHue,
    coverUrl: source.coverUrl ?? undefined,
    iconUrl: source.iconUrl ?? undefined,
    logoUrl: source.logoUrl ?? undefined,
    aboutBody: source.aboutBody ?? undefined,
    keywords: source.keywords ?? undefined,
  };
}

function blockText(
  block: ConnectedCatalog["courses"][number]["modules"][number]["lessons"][number]["body"][number],
): string {
  switch (block.type) {
    case "list":
      return block.items.join("\n");
    case "code":
      return block.code;
    case "video":
      return block.url;
    case "divider":
      return "";
    default:
      return block.text;
  }
}

function toLessonBlocks(
  body: ConnectedCatalog["courses"][number]["modules"][number]["lessons"][number]["body"],
): LessonBlock[] {
  // The contract and the renderer share one block shape; this is a structural pass-through.
  return body.map((block) => ({ ...block }) as LessonBlock);
}

export function adaptConnectedCatalog(catalog: ConnectedCatalog): {
  categories: Category[];
  communities: Community[];
  courses: Course[];
} {
  const categoryCounts = new Map<string, number>();
  for (const community of catalog.communities) {
    categoryCounts.set(
      community.categorySlug,
      (categoryCounts.get(community.categorySlug) ?? 0) + 1,
    );
  }

  const categories = catalog.categories.map<Category>((category) => ({
    id: category.id,
    name: category.name,
    slug: category.slug,
    blurb: category.blurb,
    hue: category.accentHue,
    // Counted from the communities actually visible in this catalogue, never a hardcoded number.
    communityCount: categoryCounts.get(category.slug) ?? 0,
  }));
  const communities = catalog.communities.map<Community>((community) => ({
    id: community.id,
    slug: community.slug,
    name: community.name,
    tagline: community.tagline,
    description: community.description,
    categorySlug: community.categorySlug,
    creatorHandle: community.creator?.handle,
    creatorName: community.creator?.displayName,
    creatorHeadline: community.creator?.headline,
    creatorLocation: community.creator?.location,
    creatorAvatarUrl: community.creator?.avatarUrl,
    members: community.memberCount ?? 0,
    online: 0,
    postsPerWeek: 0,
    rating: 0,
    reviews: 0,
    pricing: { type: "free" },
    privacy: community.privacy,
    joinPolicy: community.joinPolicy,
    languages: community.languages,
    // The real publish time. Empty when the catalogue has not exposed it, so the UI hides the row
    // instead of inventing a founding date.
    founded: community.publishedAt ?? "",
    rules: splitRules(community.rules),
    highlights: [],
    accentHue: community.accentHue,
    coverUrl: community.coverUrl ?? undefined,
    iconUrl: community.iconUrl ?? undefined,
    logoUrl: community.logoUrl ?? undefined,
    aboutBody: community.aboutBody ?? undefined,
    keywords: community.keywords ?? undefined,
    memberCount: community.memberCount ?? undefined,
  }));

  const courses = catalog.courses.map<Course>((course) => {
    const community = catalog.communities.find((item) => item.id === course.communityId);
    const minutes = course.modules
      .flatMap((module) => module.lessons)
      .reduce((total, lesson) => total + lesson.durationMinutes, 0);
    return {
      id: course.id,
      slug: course.slug,
      communitySlug: community?.slug ?? "unavailable-community",
      title: course.title,
      subtitle: course.subtitle,
      description: course.description,
      level: `${course.level[0]?.toUpperCase()}${course.level.slice(1)}` as Course["level"],
      categorySlug: "connected-catalogue",
      instructorHandle: course.instructor.handle,
      instructorName: course.instructor.displayName,
      instructorHeadline: course.instructor.headline,
      instructorLocation: course.instructor.location,
      instructorBio: course.instructor.bio,
      instructorAvatarUrl: course.instructor.avatarUrl,
      hours: Math.max(1, Math.round((minutes / 60) * 10) / 10),
      students: 0,
      rating: 0,
      reviews: 0,
      status: "published",
      price: "included",
      outcomes: course.outcomes,
      accentHue: community?.accentHue ?? 250,
      modules: course.modules.map((module) => ({
        id: module.id,
        title: module.title,
        lessons: module.lessons.map((lesson) => ({
          id: lesson.id,
          slug: lesson.slug,
          title: lesson.title,
          duration: `${lesson.durationMinutes} min`,
          type: lesson.kind,
          summary: lesson.summary,
          body: lesson.body.map(blockText),
          blocks: toLessonBlocks(lesson.body),
          resources: lesson.resources.map((resource) => ({
            label: resource.label,
            kind: resource.kind,
            meta: "External HTTPS resource",
            url: resource.url,
          })),
          free: lesson.isPreview,
        })),
      })),
    };
  });

  return { categories, communities, courses };
}
