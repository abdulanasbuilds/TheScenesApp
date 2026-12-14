/**
 * Pure learning-path discussion logic.
 *
 * Everything here is deterministic and side-effect free so it can be unit-tested and reused by the
 * learner board and the creator moderation view. It never persists anything.
 */

import type {
  DiscussionPost,
  DiscussionReply,
  DiscussionReport,
  DiscussionState,
  ReportStatus,
} from "./contracts";

export function normalizeAuthor(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

/** Posts for one learning path: pinned first, then newest. */
export function postsForCourse(posts: DiscussionPost[], courseSlug: string): DiscussionPost[] {
  return posts
    .filter((post) => post.courseSlug === courseSlug)
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
}

/** Distinct course slugs that already have a discussion post. */
export function coursesWithPosts(posts: DiscussionPost[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  posts.forEach((post) => {
    if (seen.has(post.courseSlug)) return;
    seen.add(post.courseSlug);
    ordered.push(post.courseSlug);
  });
  return ordered;
}

export function replyCount(post: DiscussionPost): number {
  return post.replies.length;
}

/** Case-insensitive match across title, body, author and replies. */
export function searchPosts(posts: DiscussionPost[], query: string): DiscussionPost[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return posts;
  return posts.filter((post) => {
    const haystack = [
      post.title,
      post.body,
      post.authorName,
      ...post.replies.map((reply) => `${reply.authorName} ${reply.body}`),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });
}

export function addPost(posts: DiscussionPost[], post: DiscussionPost): DiscussionPost[] {
  return [post, ...posts];
}

export function addReply(
  posts: DiscussionPost[],
  postId: string,
  reply: DiscussionReply,
): DiscussionPost[] {
  return posts.map((post) =>
    post.id === postId ? { ...post, replies: [...post.replies, reply] } : post,
  );
}

export function togglePin(posts: DiscussionPost[], postId: string): DiscussionPost[] {
  return posts.map((post) => (post.id === postId ? { ...post, pinned: !post.pinned } : post));
}

export function removePost(posts: DiscussionPost[], postId: string): DiscussionPost[] {
  return posts.filter((post) => post.id !== postId);
}

export function removeReply(
  posts: DiscussionPost[],
  postId: string,
  replyId: string,
): DiscussionPost[] {
  return posts.map((post) =>
    post.id === postId
      ? { ...post, replies: post.replies.filter((reply) => reply.id !== replyId) }
      : post,
  );
}

export function discussionSummary(state: DiscussionState) {
  const replies = state.posts.reduce((sum, post) => sum + post.replies.length, 0);
  const reports = state.reports ?? [];
  return {
    postCount: state.posts.length,
    replyCount: replies,
    courseCount: coursesWithPosts(state.posts).length,
    pinnedCount: state.posts.filter((post) => post.pinned).length,
    openReportCount: reports.filter((report) => report.status === "open").length,
  };
}

/** Prepend a report, but never stack a second open report from the same person on one target. */
export function addReport(
  reports: DiscussionReport[],
  report: DiscussionReport,
): DiscussionReport[] {
  const duplicate = reports.some(
    (existing) =>
      existing.status === "open" &&
      existing.postId === report.postId &&
      (existing.replyId ?? "") === (report.replyId ?? "") &&
      existing.reporterName.toLowerCase() === report.reporterName.toLowerCase(),
  );
  return duplicate ? reports : [report, ...reports];
}

/** Open reports, newest first, for the creator review queue. */
export function openReports(reports: DiscussionReport[]): DiscussionReport[] {
  return reports
    .filter((report) => report.status === "open")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function reportsForPost(reports: DiscussionReport[], postId: string): DiscussionReport[] {
  return reports.filter((report) => report.postId === postId);
}

export function resolveReport(
  reports: DiscussionReport[],
  id: string,
  status: Exclude<ReportStatus, "open">,
): DiscussionReport[] {
  return reports.map((report) => (report.id === id ? { ...report, status } : report));
}
