import type { EventItem } from "../../data/types";
import type { ConnectedEvent } from "./contracts";

/**
 * Adapt the database `event_json` projection into the presentation `EventItem` used by the event
 * cards, the member calendar and the public community page.
 *
 * Only fields the projection actually carries are mapped. A replay flag, a native live room and a
 * fabricated attendee list are intentionally not invented; the card hides what is absent.
 */
export function toEventItem(event: ConnectedEvent, communitySlug: string): EventItem {
  return {
    id: event.id,
    slug: event.slug,
    communitySlug,
    title: event.title,
    description: event.description,
    start: event.startAt,
    end: event.endAt ?? event.startAt,
    timezone: event.timezone,
    hostHandle: event.hostHandle ?? "",
    location: event.location ?? "Online session",
    kind: event.kind,
    attendees: event.going,
    capacity: event.capacity ?? 0,
    accentHue: event.accentHue,
    ...(event.recurrence ? { recurrence: event.recurrence } : {}),
    reminderEnabled: event.reminderEnabled,
  };
}

export function toEventItems(
  events: readonly ConnectedEvent[],
  communitySlug: string,
): EventItem[] {
  return events.map((event) => toEventItem(event, communitySlug));
}

/** The RSVP state a connected event carries for the caller, or null when nothing is chosen. */
export type EventRsvpState = ConnectedEvent["me"];

export function rsvpStateByEventId(
  events: readonly ConnectedEvent[],
): Record<string, EventRsvpState> {
  const map: Record<string, EventRsvpState> = {};
  for (const event of events) map[event.id] = event.me;
  return map;
}
