import { useCallback, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { setEventRsvp } from "./events.functions";
import type { EventRsvpInput, EventRsvpStatus } from "./contracts";

export type EventRsvpMap = Record<string, EventRsvpStatus | null>;

/**
 * A real, server-backed RSVP for connected events.
 *
 * The database derives the caller and enforces capacity (assigning `waitlist` at the limit), so the
 * hook sends only the requested state and adopts the status the server returns, then revalidates so
 * every event surface on the page reflects the committed value.
 */
export function useEventRsvp(initial: EventRsvpMap) {
  const router = useRouter();
  const [statuses, setStatuses] = useState<EventRsvpMap>(initial);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const select = useCallback(
    async (eventId: string, status: EventRsvpInput) => {
      setPendingId(eventId);
      try {
        const result = await setEventRsvp({ data: { eventId, status } });
        if (!result.ok) throw new Error(result.error.message);
        setStatuses((current) => ({ ...current, [eventId]: result.data.status }));
        await router.invalidate();
      } finally {
        setPendingId(null);
      }
    },
    [router],
  );

  return { statuses, pendingId, select };
}
