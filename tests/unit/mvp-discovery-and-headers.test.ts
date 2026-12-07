import { describe, expect, test } from "bun:test";
import { adaptConnectedCatalog } from "../../src/features/learning/catalog-adapter";
import type { ConnectedCatalog } from "../../src/features/learning/contracts";
import { applySecurityHeaders, SECURITY_HEADERS } from "../../src/middleware/security-headers";

/**
 * Discovery correctness and the production security header baseline.
 *
 * These are pure functions, so they run in the normal unit suite without a database or browser.
 */

function catalog(): ConnectedCatalog {
  return {
    categories: [
      { id: "cat-1", name: "AI", slug: "ai", blurb: "Agents", accentHue: 246 },
      { id: "cat-2", name: "Design", slug: "design", blurb: "Craft", accentHue: 320 },
      { id: "cat-3", name: "Empty", slug: "empty", blurb: "Nothing yet", accentHue: 100 },
    ],
    communities: [
      {
        id: "c0000000-0000-4000-8000-000000000001",
        slug: "first-scene",
        name: "First Scene",
        tagline: "Learn together",
        description: "A real published community.",
        categorySlug: "ai",
        privacy: "public",
        joinPolicy: "open",
        accentHue: 246,
        languages: ["en"],
        publishedAt: "2026-11-01T09:00:00.000Z",
      },
      {
        id: "c0000000-0000-4000-8000-000000000002",
        slug: "second-scene",
        name: "Second Scene",
        tagline: "More learning",
        description: "Another published community.",
        categorySlug: "ai",
        privacy: "public",
        joinPolicy: "open",
        accentHue: 200,
        languages: ["en"],
        publishedAt: null,
      },
    ],
    courses: [
      {
        id: "a0000000-0000-4000-8000-000000000001",
        communityId: "c0000000-0000-4000-8000-000000000001",
        slug: "intro-to-agents",
        title: "Intro to Agents",
        subtitle: "Build your first agent",
        description: "A practical course.",
        level: "beginner",
        access: "included",
        instructor: {
          handle: "abdulanas",
          displayName: "Abdul Anas",
          headline: "Builder",
          location: null,
          bio: null,
          avatarUrl: null,
        },
        outcomes: ["Ship an agent"],
        modules: [],
      },
    ],
  };
}

describe("connected catalogue adaptation", () => {
  test("counts communities per category from real records, not a hardcoded zero", () => {
    const adapted = adaptConnectedCatalog(catalog());
    const bySlug = new Map(adapted.categories.map((item) => [item.slug, item]));
    expect(bySlug.get("ai")?.communityCount).toBe(2);
    expect(bySlug.get("design")?.communityCount).toBe(0);
    expect(bySlug.get("empty")?.communityCount).toBe(0);
  });

  test("uses the real publish time and never invents a founding date", () => {
    const adapted = adaptConnectedCatalog(catalog());
    const bySlug = new Map(adapted.communities.map((item) => [item.slug, item]));
    expect(bySlug.get("first-scene")?.founded).toBe("2026-11-01T09:00:00.000Z");
    expect(bySlug.get("second-scene")?.founded).toBe("");
  });

  test("maps the published instructor and does not fabricate learner counts", () => {
    const adapted = adaptConnectedCatalog(catalog());
    const course = adapted.courses[0];
    expect(course.instructorHandle).toBe("abdulanas");
    expect(course.instructorName).toBe("Abdul Anas");
    expect(course.students).toBe(0);
    expect(course.reviews).toBe(0);
  });

  test("does not use a course instructor as the community creator", () => {
    const adapted = adaptConnectedCatalog(catalog());
    expect(adapted.communities[0]?.creatorHandle).toBeUndefined();
    expect(adapted.communities[0]?.creatorName).toBeUndefined();
  });

  test("maps the community's own public creator profile", () => {
    const source = catalog();
    source.communities[0] = {
      ...source.communities[0]!,
      creator: {
        handle: "scene-owner",
        displayName: "Scene Owner",
        headline: "Community host",
        location: "Accra",
        avatarUrl: "https://images.example.com/owner.webp",
      },
    };

    const adapted = adaptConnectedCatalog(source);
    expect(adapted.communities[0]).toMatchObject({
      creatorHandle: "scene-owner",
      creatorName: "Scene Owner",
      creatorHeadline: "Community host",
      creatorLocation: "Accra",
      creatorAvatarUrl: "https://images.example.com/owner.webp",
    });
  });
});

describe("security response headers", () => {
  test("sets the baseline hardening headers on every response", () => {
    const headers = new Headers();
    applySecurityHeaders(headers, false);
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("x-frame-options")).toBe("DENY");
    expect(headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(headers.get("content-security-policy")).toContain("object-src 'none'");
    expect(headers.get("permissions-policy")).toContain("camera=()");
    expect(headers.get("strict-transport-security")).toBeNull();
  });

  test("emits HSTS only on HTTPS", () => {
    const headers = new Headers();
    applySecurityHeaders(headers, true);
    expect(headers.get("strict-transport-security")).toContain("max-age=63072000");
  });

  test("never embeds a wildcard script source", () => {
    expect(SECURITY_HEADERS["content-security-policy"]).not.toContain("script-src *");
    expect(SECURITY_HEADERS["content-security-policy"]).not.toContain("unsafe-eval");
  });
});
