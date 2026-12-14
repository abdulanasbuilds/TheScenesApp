import { z } from "zod";

/**
 * Event contracts.
 *
 * These schemas are shared by the server functions and the event UI. They mirror the database
 * constraints in `mvp_0026_events` so an invalid event is rejected before any write happens, and the
 * DTOs mirror the `event_json` projection the database returns.
 */

export const eventKindSchema = z.enum(["live", "workshop", "office-hours", "meetup"]);
export const eventStatusSchema = z.enum(["draft", "scheduled", "live", "cancelled", "completed"]);
/** External meeting/streaming providers a live session can be hosted on. */
export const eventProviderSchema = z.enum([
  "native",
  "zoom",
  "google_meet",
  "youtube_live",
  "microsoft_teams",
  "external",
]);
export const eventVisibilitySchema = z.enum(["public", "members"]);
/** The full RSVP state the database may hold. `waitlist` is assigned automatically at capacity. */
export const eventRsvpStatusSchema = z.enum(["going", "interested", "waitlist", "cancelled"]);
/** The RSVP states a member may choose; `waitlist` is never chosen directly. */
export const eventRsvpInputSchema = z.enum(["going", "interested", "cancelled"]);

const uuid = z.string().uuid();

/** An optional https link: an empty string is normalised to null (no link). */
const optionalHttpsUrl = z
  .union([z.string().trim().url().startsWith("https://").max(2048), z.literal("")])
  .nullable()
  .transform((value) => (value ? value : null));

/** An optional free-text field: an empty string is normalised to null. */
const optionalText = (max: number) =>
  z
    .union([z.string().trim().max(max), z.literal("")])
    .nullable()
    .transform((value) => (value ? value : null));

/** An optional timestamp: an empty string is normalised to null. */
const optionalTimestamp = z
  .union([z.string().trim().min(1), z.literal("")])
  .nullable()
  .transform((value) => (value ? value : null));

const eventFieldsShape = {
  communityId: uuid,
  title: z.string().trim().min(2, "Use at least 2 characters.").max(140),
  description: z.string().trim().max(5000).default(""),
  startAt: z.string().trim().min(1, "Choose a start time."),
  endAt: optionalTimestamp.default(null),
  timezone: z.string().trim().min(1).max(60).default("UTC"),
  location: optionalText(300).default(null),
  meetingUrl: optionalHttpsUrl.default(null),
  kind: eventKindSchema.default("live"),
  capacity: z.number().int().min(1).max(100000).nullable().default(null),
  recurrence: optionalText(120).default(null),
  reminderEnabled: z.boolean().default(false),
};

export const createEventSchema = z.object(eventFieldsShape);
export const updateEventSchema = z.object({ ...eventFieldsShape, eventId: uuid });

export const setEventStatusSchema = z.object({
  eventId: uuid,
  status: z.enum(["scheduled", "cancelled", "completed"]),
});
export const deleteEventSchema = z.object({ eventId: uuid });
export const setEventRsvpSchema = z.object({ eventId: uuid, status: eventRsvpInputSchema });

export const communityIdQuerySchema = z.object({ communityId: uuid });
export const eventIdQuerySchema = z.object({ eventId: uuid });

export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;
export type EventRsvpInput = z.infer<typeof eventRsvpInputSchema>;
export type EventRsvpStatus = z.infer<typeof eventRsvpStatusSchema>;

/**
 * The `event_json` projection returned by the database. `meetingUrl` is populated only when the
 * caller is a member or manager of the community (and cleared for public reads).
 */
export const connectedEventSchema = z.object({
  id: uuid,
  communityId: uuid,
  slug: z.string(),
  title: z.string(),
  description: z.string(),
  location: z.string().nullable(),
  meetingUrl: z.string().nullable(),
  startAt: z.string(),
  endAt: z.string().nullable(),
  timezone: z.string(),
  kind: eventKindSchema,
  provider: eventProviderSchema.default("external"),
  visibility: eventVisibilitySchema.default("public"),
  durationMinutes: z.number().int().nullable().default(null),
  membersOnly: z.boolean().default(false),
  registrationRequired: z.boolean().default(false),
  reminderOffsets: z.array(z.number().int()).default([]),
  recordingUrl: z.string().nullable().default(null),
  capacity: z.number().nullable(),
  recurrence: z.string().nullable(),
  reminderEnabled: z.boolean(),
  status: eventStatusSchema,
  accentHue: z.number(),
  hostId: uuid.nullable(),
  hostName: z.string().nullable(),
  hostHandle: z.string().nullable(),
  going: z.number().int(),
  interested: z.number().int(),
  me: eventRsvpStatusSchema.nullable(),
});

export type ConnectedEvent = z.infer<typeof connectedEventSchema>;

/** Provider labels used in the creator picker and on session surfaces. */
export const EVENT_PROVIDER_LABELS: Record<
  z.infer<typeof eventProviderSchema>,
  string
> = Object.freeze({
  native: "The Scenes Live (not available yet)",
  zoom: "Zoom",
  google_meet: "Google Meet",
  youtube_live: "YouTube Live",
  microsoft_teams: "Microsoft Teams",
  external: "Other external link",
});

/** Providers a creator can actually operate today. `native` is intentionally excluded. */
export const SELECTABLE_EVENT_PROVIDERS = [
  "zoom",
  "google_meet",
  "youtube_live",
  "microsoft_teams",
  "external",
] as const;

/**
 * Live-session save input. `sessionId` is null on create. Reminder offsets are minutes before the
 * start (the product default is 24 h / 1 h / 15 min). A session that is not a draft must carry a
 * meeting link; the server enforces that too.
 */
export const liveSessionSaveSchema = z.object({
  sessionId: uuid.nullable().default(null),
  communityId: uuid,
  title: z.string().trim().min(2, "Use at least 2 characters.").max(140),
  description: z.string().trim().max(5000).default(""),
  kind: eventKindSchema.default("live"),
  provider: eventProviderSchema.default("external"),
  meetingUrl: optionalHttpsUrl.default(null),
  startAt: z.string().trim().min(1, "Choose a start time."),
  endAt: optionalTimestamp.default(null),
  durationMinutes: z.number().int().min(1).max(1440).nullable().default(null),
  timezone: z.string().trim().min(1).max(60).default("UTC"),
  visibility: eventVisibilitySchema.default("members"),
  membersOnly: z.boolean().default(true),
  registrationRequired: z.boolean().default(false),
  capacity: z.number().int().min(1).max(100000).nullable().default(null),
  status: z.enum(["draft", "scheduled"]).default("draft"),
  reminderOffsets: z.array(z.number().int().min(1).max(20160)).max(5).default([1440, 60, 15]),
});

export const liveSessionStatusSchema = z.object({
  sessionId: uuid,
  status: z.enum(["draft", "scheduled", "live", "completed", "cancelled"]),
});

export const deleteLiveSessionSchema = z.object({ sessionId: uuid });

export type LiveSessionSaveInput = z.infer<typeof liveSessionSaveSchema>;

export const connectedEventListSchema = z.object({
  ok: z.boolean(),
  code: z.string().optional(),
  returned: z.number().int().optional(),
  events: z.array(connectedEventSchema).default([]),
});

export const connectedEventResultSchema = z.object({
  ok: z.boolean(),
  code: z.string().optional(),
  event: connectedEventSchema.nullable().default(null),
});

export type ConnectedEventList = Readonly<{
  events: readonly ConnectedEvent[];
  returned: number;
}>;

export type EventMutationResult = Readonly<{
  changed: boolean;
  eventId?: string;
  slug?: string;
}>;

export type EventRsvpResult = Readonly<{
  status: z.infer<typeof eventRsvpStatusSchema>;
  changed: boolean;
}>;

/**
 * The member-facing join window for a live session.
 *
 * The meeting link is only revealed shortly before the session starts and is closed once it ends, so
 * an early visitor cannot walk into an empty room and a late one is told the room has closed. The
 * rule lives here — rather than inline in the event page — so it is unit tested directly.
 */
export const SESSION_JOIN_LEAD_MS = 5 * 60 * 1000;
export const DEFAULT_SESSION_DURATION_MS = 2 * 60 * 60 * 1000;

export type SessionJoinWindow = Readonly<{
  /** When the meeting link becomes available. */
  joinOpensAt: number;
  /** When the session is treated as finished; falls back to a 2-hour window. */
  endsAt: number;
  /** True while the link should be shown. */
  open: boolean;
  /** True once the session has finished. */
  ended: boolean;
}>;

function toEpoch(value: string | number): number {
  return typeof value === "number" ? value : Date.parse(value);
}

export function resolveSessionJoinWindow(
  startAt: string | number,
  endAt: string | number | null | undefined,
  now: number,
): SessionJoinWindow {
  const startsAt = toEpoch(startAt);
  const rawEndsAt = endAt == null ? Number.NaN : toEpoch(endAt);
  const endsAt =
    Number.isFinite(rawEndsAt) && rawEndsAt > startsAt
      ? rawEndsAt
      : startsAt + DEFAULT_SESSION_DURATION_MS;
  const joinOpensAt = startsAt - SESSION_JOIN_LEAD_MS;
  return {
    joinOpensAt,
    endsAt,
    open: now >= joinOpensAt && now <= endsAt,
    ended: now > endsAt,
  };
}
