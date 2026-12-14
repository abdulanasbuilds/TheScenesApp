/**
 * Wire shapes shared by the community read services and the components that render them.
 *
 * These live outside the server tree because the browser receives them as loader data and needs the
 * shape at compile time. They are plain types with no server behaviour, so nothing protected is
 * reachable from the client bundle.
 */

export type CommunityFeedCategory = Readonly<{
  id: string;
  name: string;
  slug: string;
  emoji: string;
  postingPermission: "anyone" | "admins";
  position: number;
}>;

export type FeedReaction = Readonly<{ emoji: string; count: number }>;

export type CommunityFeedPost = Readonly<{
  id: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  authorAvatarUrl: string | null;
  title: string | null;
  body: string;
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
  categoryId: string | null;
  categoryName: string | null;
  categoryEmoji: string | null;
  isPinned: boolean;
  isAction: boolean;
  actionPrompt: string | null;
  reactionCounts: FeedReaction[];
  viewerReactions: string[];
  commentCount: number;
  actionCompleted: boolean;
}>;

export type CommunityFeed = Readonly<{
  communityId: string;
  viewerId: string;
  viewerRole: "member" | "moderator" | "manager" | null;
  canModerate: boolean;
  canPost: boolean;
  categories: CommunityFeedCategory[];
  posts: CommunityFeedPost[];
}>;

export type CommunityPostComment = Readonly<{
  id: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  authorAvatarUrl: string | null;
  body: string;
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
}>;

export type CommunityPostThread = Readonly<{
  post: CommunityFeedPost;
  comments: CommunityPostComment[];
  viewerId: string;
  canModerate: boolean;
}>;

export type MembershipQuestion = Readonly<{
  id: string;
  prompt: string;
  kind: "text" | "multiple_choice";
  options: string[];
  required: boolean;
}>;

export type MembershipRequest = Readonly<{
  id: string;
  userId: string;
  displayName: string;
  handle: string;
  avatarUrl: string | null;
  message: string | null;
  requestedAt: string | null;
  answers: ReadonlyArray<{ questionId: string; prompt: string; answer: string }>;
}>;

export type MyMembership = Readonly<{
  status: "active" | "invited" | "pending" | "paused" | "banned" | "left" | null;
  role: string | null;
}>;

export type CommunityLink = Readonly<{
  id: string;
  label: string;
  url: string;
  visibility: "public" | "members";
  position: number;
}>;

export type LevelReward = Readonly<{ level: number; reward: string }>;

/** The branding subset the public community page renders for visitors. */
export type PublicBranding = Readonly<{
  aboutBody: string;
  keywords: string[];
  coverUrl: string | null;
  iconUrl: string | null;
  logoUrl: string | null;
}>;

export type CommunityBranding = Readonly<{
  id: string;
  name: string;
  tagline: string;
  description: string;
  aboutBody: string;
  coverUrl: string | null;
  iconUrl: string | null;
  logoUrl: string | null;
  groupColor: string;
  keywords: string[];
  welcomeMessage: string;
  welcomeEnabled: boolean;
}>;
