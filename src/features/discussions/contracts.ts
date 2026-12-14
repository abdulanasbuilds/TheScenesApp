/**
 * Course (learning-path) discussion contracts.
 *
 * Discussions hang off a learning path identified by its course slug, so a conversation stays with
 * the course it is about. They currently live in a local sandbox: posts are stored in this browser
 * only and are never sent to another person or a server. Every surface states that honestly.
 */

export type DiscussionReply = {
  id: string;
  authorName: string;
  body: string;
  createdAt: string;
};

export type DiscussionPost = {
  id: string;
  courseSlug: string;
  courseTitle: string;
  authorName: string;
  title: string;
  body: string;
  pinned: boolean;
  createdAt: string;
  replies: DiscussionReply[];
};

export type DiscussionState = {
  posts: DiscussionPost[];
  reports: DiscussionReport[];
};

export type ReportReason = "spam" | "harassment" | "off_topic" | "other";

export type ReportStatus = "open" | "dismissed" | "removed";

/**
 * A learner's report about a post or a single reply. Reports are local moderation input: they live
 * in this browser and are reviewed in the creator workspace. Nothing is sent anywhere.
 */
export type DiscussionReport = {
  id: string;
  postId: string;
  /** Null when the report is about the whole post rather than one reply. */
  replyId: string | null;
  courseTitle: string;
  targetTitle: string;
  targetAuthor: string;
  reporterName: string;
  reason: ReportReason;
  note: string;
  createdAt: string;
  status: ReportStatus;
};
