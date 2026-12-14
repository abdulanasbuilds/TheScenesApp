import { describe, expect, test } from "bun:test";
import type { DiscussionPost, DiscussionReport } from "../../src/features/discussions/contracts";
import {
  addPost,
  addReply,
  addReport,
  coursesWithPosts,
  discussionSummary,
  normalizeAuthor,
  openReports,
  postsForCourse,
  removePost,
  removeReply,
  replyCount,
  reportsForPost,
  resolveReport,
  searchPosts,
  togglePin,
} from "../../src/features/discussions/domain";

function makePost(overrides: Partial<DiscussionPost> = {}): DiscussionPost {
  return {
    id: "post-1",
    courseSlug: "foundations",
    courseTitle: "Foundations",
    authorName: "Ama",
    title: "First question",
    body: "How do I start?",
    pinned: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    replies: [],
    ...overrides,
  };
}

function makeReport(overrides: Partial<DiscussionReport> = {}): DiscussionReport {
  return {
    id: "rep-1",
    postId: "post-1",
    replyId: null,
    courseTitle: "Foundations",
    targetTitle: "First question",
    targetAuthor: "Ama",
    reporterName: "Kojo",
    reason: "spam",
    note: "",
    createdAt: "2026-01-02T00:00:00.000Z",
    status: "open",
    ...overrides,
  };
}

describe("discussion author names", () => {
  test("trims and collapses whitespace", () => {
    expect(normalizeAuthor("  Ama   Mensah  ")).toBe("Ama Mensah");
  });
});

describe("course boards", () => {
  test("filters to one course and orders pinned first then newest", () => {
    const posts = [
      makePost({ id: "old", createdAt: "2026-01-01T00:00:00.000Z" }),
      makePost({ id: "new", createdAt: "2026-01-03T00:00:00.000Z" }),
      makePost({ id: "pinned", pinned: true, createdAt: "2026-01-02T00:00:00.000Z" }),
      makePost({ id: "other", courseSlug: "other-course" }),
    ];
    const board = postsForCourse(posts, "foundations");
    expect(board.map((post) => post.id)).toEqual(["pinned", "new", "old"]);
  });

  test("lists distinct course slugs in first-seen order", () => {
    const posts = [
      makePost({ id: "a", courseSlug: "foundations" }),
      makePost({ id: "b", courseSlug: "leadership" }),
      makePost({ id: "c", courseSlug: "foundations" }),
    ];
    expect(coursesWithPosts(posts)).toEqual(["foundations", "leadership"]);
  });

  test("counts replies on a post", () => {
    const post = makePost({
      replies: [
        { id: "r1", authorName: "Ama", body: "a", createdAt: "2026-01-01T00:00:00.000Z" },
        { id: "r2", authorName: "Kojo", body: "b", createdAt: "2026-01-01T00:00:00.000Z" },
      ],
    });
    expect(replyCount(post)).toBe(2);
  });
});

describe("search", () => {
  const posts = [
    makePost({ id: "a", title: "Publishing cadence", body: "weekly rhythm" }),
    makePost({
      id: "b",
      title: "Tools",
      body: "stack",
      replies: [
        {
          id: "r",
          authorName: "Kojo",
          body: "try a simple checklist",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    }),
  ];

  test("returns every post for an empty query", () => {
    expect(searchPosts(posts, "   ")).toHaveLength(2);
  });

  test("matches title, body, author and replies case-insensitively", () => {
    expect(searchPosts(posts, "CADENCE").map((post) => post.id)).toEqual(["a"]);
    expect(searchPosts(posts, "stack").map((post) => post.id)).toEqual(["b"]);
    expect(searchPosts(posts, "checklist").map((post) => post.id)).toEqual(["b"]);
    expect(searchPosts(posts, "ama").map((post) => post.id)).toEqual(["a", "b"]);
  });
});

describe("mutations are pure", () => {
  test("addPost prepends without mutating the original", () => {
    const posts = [makePost({ id: "a" })];
    const next = addPost(posts, makePost({ id: "b" }));
    expect(next.map((post) => post.id)).toEqual(["b", "a"]);
    expect(posts).toHaveLength(1);
  });

  test("addReply appends only to the target post", () => {
    const posts = [makePost({ id: "a" }), makePost({ id: "b" })];
    const next = addReply(posts, "b", {
      id: "r1",
      authorName: "Kojo",
      body: "reply",
      createdAt: "2026-01-02T00:00:00.000Z",
    });
    expect(next[0]?.replies).toHaveLength(0);
    expect(next[1]?.replies.map((reply) => reply.id)).toEqual(["r1"]);
  });

  test("togglePin flips only the target post", () => {
    const posts = [makePost({ id: "a" }), makePost({ id: "b", pinned: true })];
    const next = togglePin(posts, "b");
    expect(next[0]?.pinned).toBe(false);
    expect(next[1]?.pinned).toBe(false);
    expect(togglePin(next, "b")[1]?.pinned).toBe(true);
  });

  test("removePost removes the post entirely", () => {
    const posts = [makePost({ id: "a" }), makePost({ id: "b" })];
    expect(removePost(posts, "a").map((post) => post.id)).toEqual(["b"]);
  });

  test("removeReply removes one reply and keeps the rest", () => {
    const posts = [
      makePost({
        id: "a",
        replies: [
          { id: "r1", authorName: "Ama", body: "a", createdAt: "2026-01-01T00:00:00.000Z" },
          { id: "r2", authorName: "Kojo", body: "b", createdAt: "2026-01-01T00:00:00.000Z" },
        ],
      }),
    ];
    const next = removeReply(posts, "a", "r1");
    expect(next[0]?.replies.map((reply) => reply.id)).toEqual(["r2"]);
  });
});

describe("discussion summary", () => {
  test("counts posts, replies, course boards, pinned threads and open reports", () => {
    const summary = discussionSummary({
      posts: [
        makePost({
          id: "a",
          pinned: true,
          replies: [
            { id: "r", authorName: "Ama", body: "a", createdAt: "2026-01-01T00:00:00.000Z" },
          ],
        }),
        makePost({ id: "b", courseSlug: "leadership" }),
      ],
      reports: [makeReport({ id: "open-1" }), makeReport({ id: "closed-1", status: "dismissed" })],
    });
    expect(summary).toEqual({
      postCount: 2,
      replyCount: 1,
      courseCount: 2,
      pinnedCount: 1,
      openReportCount: 1,
    });
  });
});

describe("content reports", () => {
  test("addReport prepends a new report without mutating the original", () => {
    const reports = [makeReport({ id: "a" })];
    const next = addReport(reports, makeReport({ id: "b", postId: "post-2" }));
    expect(next.map((report) => report.id)).toEqual(["b", "a"]);
    expect(reports).toHaveLength(1);
  });

  test("addReport ignores a second open report from the same reporter on the same target", () => {
    const reports = [makeReport({ id: "a", reporterName: "Kojo" })];
    const duplicate = addReport(reports, makeReport({ id: "b", reporterName: "kojo" }));
    expect(duplicate).toBe(reports);

    const differentPost = addReport(reports, makeReport({ id: "c", postId: "post-2" }));
    expect(differentPost).toHaveLength(2);

    const differentReporter = addReport(reports, makeReport({ id: "d", reporterName: "Ama" }));
    expect(differentReporter).toHaveLength(2);
  });

  test("openReports keeps only open reports, newest first", () => {
    const reports = [
      makeReport({ id: "old", createdAt: "2026-01-01T00:00:00.000Z" }),
      makeReport({ id: "new", createdAt: "2026-01-05T00:00:00.000Z" }),
      makeReport({ id: "closed", status: "removed" }),
    ];
    expect(openReports(reports).map((report) => report.id)).toEqual(["new", "old"]);
  });

  test("resolveReport closes one report and keeps the rest", () => {
    const reports = [makeReport({ id: "a" }), makeReport({ id: "b" })];
    const next = resolveReport(reports, "a", "removed");
    expect(next[0]?.status).toBe("removed");
    expect(next[1]?.status).toBe("open");
    expect(reports[0]?.status).toBe("open");
  });

  test("reportsForPost filters to one thread", () => {
    const reports = [makeReport({ id: "a" }), makeReport({ id: "b", postId: "post-2" })];
    expect(reportsForPost(reports, "post-1").map((report) => report.id)).toEqual(["a"]);
  });
});
