import type { LessonBlock } from "../lib/rich-text";

export type Category = {
  id: string;
  name: string;
  slug: string;
  blurb: string;
  hue: number;
  communityCount: number;
};

export type Creator = {
  id: string;
  name: string;
  handle: string;
  headline: string;
  bio: string;
  location: string;
  verified: boolean;
  followers: number;
  communities: string[];
  expertise: string[];
  /** Absolute public URL of the creator's avatar image, when set. */
  avatarUrl?: string;
  /** Absolute public URL of the creator's cover image, when set. */
  coverUrl?: string;
};

export type PricingModel =
  | { type: "free" }
  | {
      type: "subscription" | "one-time";
      amount: number;
      interval?: "month" | "year";
    };

export type CommunitySpace = {
  id: string;
  name: string;
  group: string;
  type: "posts" | "chat" | "events" | "courses";
  layout: "feed" | "list" | "card";
  iconUrl?: string;
};

export type Community = {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  categorySlug: string;
  creatorHandle?: string;
  creatorName?: string;
  creatorHeadline?: string | null;
  creatorLocation?: string | null;
  creatorAvatarUrl?: string | null;
  members: number;
  online: number;
  postsPerWeek: number;
  rating: number;
  reviews: number;
  pricing: PricingModel;
  privacy: "public" | "private";
  joinPolicy?: "open" | "invite";
  languages: string[];
  founded: string;
  rules: string[];
  highlights: string[];
  screeningQuestions?: string[];
  iconUrl?: string;
  logoUrl?: string;
  coverUrl?: string;
  brandColor?: string;
  keywords?: string[];
  customDomain?: string;
  minPostLevel?: number;
  spaces?: CommunitySpace[];
  externalLinks?: { label: string; url: string }[];
  /** Long-form About copy written by the community owner, rendered on the public landing page. */
  aboutBody?: string;
  accentHue: number;
  featured?: boolean;
  joined?: boolean;
};

export type Lesson = {
  id: string;
  slug?: string;
  title: string;
  duration: string;
  type: "video" | "reading" | "exercise";
  summary: string;
  body: string[];
  /**
   * Structured content blocks when the source carries them (connected lessons). `body` remains the
   * flattened text fallback for any consumer that only needs plain strings.
   */
  blocks?: LessonBlock[];
  resources: { label: string; kind: string; meta: string; url?: string }[];
  free?: boolean;
  dripDays?: number;
};

export type Module = {
  id: string;
  title: string;
  lessons: Lesson[];
};

export type Course = {
  id: string;
  slug: string;
  communitySlug: string;
  title: string;
  subtitle: string;
  description: string;
  level: "Beginner" | "Intermediate" | "Advanced";
  categorySlug: string;
  instructorHandle: string;
  instructorName?: string;
  instructorHeadline?: string | null;
  instructorLocation?: string | null;
  instructorBio?: string | null;
  instructorAvatarUrl?: string | null;
  hours: number;
  students: number;
  rating: number;
  reviews: number;
  status: "published" | "draft";
  price: number | "included";
  modules: Module[];
  outcomes: string[];
  coverUrl?: string;
  accentHue: number;
};

export type PostComment = {
  id: string;
  authorId: string;
  body: string;
  createdAt: string;
  likes: number;
  replies?: PostComment[];
};

export type Post = {
  id: string;
  communitySlug: string;
  authorId: string;
  category: string;
  title?: string;
  body: string;
  createdAt: string;
  likes: number;
  comments: PostComment[];
  pinned?: boolean;
  attachment?: { label: string; kind: "image" | "file" | "link"; meta: string };
};

export type Member = {
  id: string;
  name: string;
  handle: string;
  role: "Owner" | "Admin" | "Moderator" | "Member";
  headline: string;
  bio: string;
  location: string;
  /** Absolute public URL of the member's avatar image, when set. */
  avatarUrl?: string;
  /** Absolute public URL of the member's cover image, when set. */
  coverUrl?: string;
  joined: string;
  points: number;
  level: number;
  status: "active" | "invited" | "paused";
  communities: string[];
  badges: string[];
  online: boolean;
};

export type EventItem = {
  id: string;
  slug: string;
  communitySlug: string;
  title: string;
  description: string;
  start: string;
  end: string;
  timezone: string;
  hostHandle: string;
  location: string;
  kind: "live" | "workshop" | "office-hours" | "meetup";
  attendees: number;
  capacity: number;
  replay?: boolean;
  recurrence?: string;
  reminderEnabled?: boolean;
  liveRoom?: boolean;
  accentHue: number;
};

export type Product = {
  id: string;
  slug: string;
  title: string;
  blurb: string;
  description: string;
  creatorHandle: string;
  category: string;
  price: number;
  compareAt?: number;
  rating: number;
  reviews: number;
  sales: number;
  format: string;
  includes: string[];
  accentHue: number;
  bestseller?: boolean;
};

export type NotificationItem = {
  id: string;
  kind: "comment" | "mention" | "event" | "course" | "system";
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  href?: string;
  actorId?: string;
};

export type Order = {
  id: string;
  date: string;
  customer: string;
  item: string;
  kind: "course" | "product" | "membership" | "event";
  amount: number;
  fee: number;
  status: "paid" | "pending" | "refunded";
};

export type Plan = {
  id: "free" | "creator" | "studio";
  name: string;
  audience: string;
  priceLabel: string;
  priceNote: string;
  fee: string;
  highlighted?: boolean;
  features: { label: string; included: boolean | "addon" }[];
};
