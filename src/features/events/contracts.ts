import { z } from "zod";

/**
 * Event contracts.
 *
 * These schemas are shared by the server functions and the event UI. They mirror the database
 * constraints in `mvp_0026_events` so an invalid event is rejected before any write happens, and the
 * DTOs mirror the `event_json` projection the database returns.
 */

export const eventKindSchema = z.enum(["live", "workshop", "office-hours", "meetup"]);
export const eventStatusSchema = z.enum(["scheduled", "cancelled", "completed"]);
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

export const setEventStatusSchema = z.object({ eventId: uuid, status: eventStatusSchema });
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
