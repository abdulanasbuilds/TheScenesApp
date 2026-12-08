/**
 * Feedback contracts (P4-S4 / ADR-049, migrated to Notion under ADR-054).
 *
 * Feedback is an internal operational signal for the founder. It is not a durable product database,
 * not an authorization surface and never shown to other users. A submission is validated, rate
 * limited and filed as a page in a private Notion database by a server-only adapter. The browser never
 * talks to Notion and never learns the database, workspace or credential.
 */

export const FEEDBACK_SUBJECT_MIN = 3;
export const FEEDBACK_SUBJECT_MAX = 120;
export const FEEDBACK_MESSAGE_MIN = 10;
export const FEEDBACK_MESSAGE_MAX = 2000;
export const FEEDBACK_ROUTE_MAX = 512;
export const FEEDBACK_EMAIL_MAX = 254;

/**
 * Feedback categories collected by the in-app form. They group submissions for the founder and never
 * change authorization or storage. Each maps to one Notion `Category` select option (see below); the
 * original label is also preserved in the page's internal metadata so nothing is lost when two source
 * categories collapse onto one Notion option.
 */
export const FEEDBACK_CATEGORIES = [
  "general",
  "bug",
  "feature-request",
  "complaint",
  "payment",
  "course",
  "marketplace",
  "events",
  "community",
] as const;

export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_CATEGORY_LABELS: Readonly<Record<FeedbackCategory, string>> = Object.freeze({
  general: "General feedback",
  bug: "Bug report",
  "feature-request": "Feature request",
  complaint: "Complaint",
  payment: "Payment problem",
  course: "Course problem",
  marketplace: "Marketplace problem",
  events: "Events problem",
  community: "Community problem",
});

/** The exact option set of the Notion `Category` select property in the master feedback database. */
export const FEEDBACK_NOTION_CATEGORIES = [
  "Bug",
  "Feature",
  "UI-UX",
  "General",
  "Payments",
  "Security",
  "Other",
] as const;

export type FeedbackNotionCategory = (typeof FEEDBACK_NOTION_CATEGORIES)[number];

/**
 * How each in-app category is filed in Notion. `Security` is reserved for manual triage because the
 * public form has no security channel; complaints and area-specific problems fall back to `General`
 * unless an operator re-categorises them.
 */
export const FEEDBACK_CATEGORY_NOTION: Readonly<Record<FeedbackCategory, FeedbackNotionCategory>> =
  Object.freeze({
    general: "General",
    bug: "Bug",
    "feature-request": "Feature",
    complaint: "General",
    payment: "Payments",
    course: "General",
    marketplace: "General",
    events: "General",
    community: "General",
  });

/** The platform area a submission is about. Helper context only, never authorization. */
export const FEEDBACK_AREAS = [
  "account",
  "learning",
  "community",
  "marketplace",
  "events",
  "payments",
  "creator-tools",
  "notifications",
  "other",
] as const;

export type FeedbackArea = (typeof FEEDBACK_AREAS)[number];

export const FEEDBACK_AREA_LABELS: Readonly<Record<FeedbackArea, string>> = Object.freeze({
  account: "Account and sign-in",
  learning: "Courses and learning",
  community: "Communities and posts",
  marketplace: "Marketplace",
  events: "Events and live sessions",
  payments: "Payments and subscriptions",
  "creator-tools": "Creator workspace",
  notifications: "Notifications",
  other: "Something else",
});

/** Anchor to the single feedback form on the Help page, reused by footer and dashboard entry points. */
export const FEEDBACK_LINK = "/help#feedback";

/**
 * How a submission was handled.
 *
 * - `provider` — a configured server provider accepted it (a Notion page was created);
 * - `local-preview` — the deterministic in-memory provider used by fixture/local mode and tests. It
 *   never claims that a human received the note.
 */
export type FeedbackDelivery = "provider" | "local-preview";

export type FeedbackReceipt = Readonly<{
  accepted: true;
  delivery: FeedbackDelivery;
  /**
   * Internal confirmation reference for logs and tests. It is deliberately never rendered: no
   * database, workspace or page-management detail reaches the browser.
   */
  reference: string | null;
}>;

export type FeedbackProviderKind = "memory" | "notion";

export type FeedbackProviderState =
  | Readonly<{ state: "ready"; provider: FeedbackProviderKind }>
  | Readonly<{ state: "disabled"; provider: "none" }>
  | Readonly<{ state: "misconfigured"; provider: "notion"; problems: readonly string[] }>;
