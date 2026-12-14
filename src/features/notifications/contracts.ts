import { z } from "zod";

/**
 * Connected notification contracts (P4-S3).
 *
 * The href allowlist is the same set of internal route families enforced by the database check, so a
 * notification row can never carry an absolute URL or an unapproved path.
 */

export const NOTIFICATION_TYPES = [
  "community_joined",
  "course_enrolled",
  "lesson_completed",
  "system",
  "community_invitation",
  "membership_request",
  "membership_approved",
  "membership_rejected",
  "new_member",
  "new_post",
  "new_comment",
  "new_reply",
  "mention",
  "reaction",
  "course_published",
  "lesson_published",
  "course_update",
  "learning_reminder",
  "course_completed",
  "session_scheduled",
  "session_reminder",
  "session_rescheduled",
  "session_cancelled",
  "event_update",
  "announcement",
  "account_security",
  "account_change",
  "platform_announcement",
] as const;

/** The coarse app category each notification type belongs to (mirrors the preference columns). */
export const NOTIFICATION_CATEGORY_BY_TYPE: Record<
  (typeof NOTIFICATION_TYPES)[number],
  "community" | "learning" | "product" | "account"
> = Object.freeze({
  community_joined: "community",
  community_invitation: "community",
  membership_request: "community",
  membership_approved: "community",
  membership_rejected: "community",
  new_member: "community",
  new_post: "community",
  new_comment: "community",
  new_reply: "community",
  mention: "community",
  reaction: "community",
  session_scheduled: "community",
  session_reminder: "community",
  session_rescheduled: "community",
  session_cancelled: "community",
  event_update: "community",
  announcement: "community",
  course_enrolled: "learning",
  lesson_completed: "learning",
  course_published: "learning",
  lesson_published: "learning",
  course_update: "learning",
  learning_reminder: "learning",
  course_completed: "learning",
  system: "product",
  platform_announcement: "product",
  account_security: "account",
  account_change: "account",
});

/** Notification types that are operational/account critical and shown regardless of category filter. */
export const NOTIFICATION_CATEGORY_FILTERS = Object.freeze([
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "community", label: "Community" },
  { id: "learning", label: "Learning" },
  { id: "product", label: "Product" },
] as const);

export const notificationHrefSchema = z
  .string()
  .max(220)
  .regex(
    /^\/(?:home|my-learning|notifications|settings|explore|dashboard\/community|c\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/(?:classroom\/[a-z0-9]+(?:-[a-z0-9]+)*|calendar|members|events\/[a-z0-9]+(?:-[a-z0-9]+)*))?)$/,
    "Notification links must be an approved internal path.",
  );

export const notificationItemSchema = z.object({
  id: z.string().uuid(),
  type: z.enum(NOTIFICATION_TYPES),
  title: z.string().min(1).max(120),
  body: z.string().min(1).max(500),
  href: notificationHrefSchema.nullable(),
  read: z.boolean(),
  createdAt: z.string(),
});

export type NotificationItem = z.infer<typeof notificationItemSchema>;

export const NOTIFICATION_PAGE_SIZE = 20;
export const NOTIFICATION_PAGE_MAX = 50;

export const notificationPageSchema = z.object({
  items: z.array(notificationItemSchema),
  nextCursor: z.string().nullable(),
  unreadCount: z.number().int().nonnegative(),
});

export type NotificationPage = z.infer<typeof notificationPageSchema>;

export const notificationSummarySchema = z.object({
  unreadCount: z.number().int().nonnegative(),
});

export type NotificationSummary = z.infer<typeof notificationSummarySchema>;

export const notificationMarkResultSchema = z.object({
  changed: z.number().int().nonnegative(),
  unreadCount: z.number().int().nonnegative(),
});

export type NotificationMarkResult = z.infer<typeof notificationMarkResultSchema>;

export const notificationPreferencesSchema = z.object({
  inAppLearning: z.boolean(),
  inAppCommunity: z.boolean(),
  inAppProduct: z.boolean(),
  emailLearning: z.boolean(),
  emailCommunity: z.boolean(),
  emailProduct: z.boolean(),
  pushLearning: z.boolean(),
  pushCommunity: z.boolean(),
  pushProduct: z.boolean(),
});

export type NotificationPreferences = z.infer<typeof notificationPreferencesSchema>;

/**
 * Safe defaults, shared by the server (when no preference row exists) and the client (initial form
 * state). In-app categories default on; email and push default off because no delivery provider is
 * configured in this phase.
 */
export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = Object.freeze({
  inAppLearning: true,
  inAppCommunity: true,
  inAppProduct: true,
  emailLearning: false,
  emailCommunity: false,
  emailProduct: false,
  pushLearning: false,
  pushCommunity: false,
  pushProduct: false,
});
