import "@tanstack/react-start/server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "../../../db/database.types";
import {
  connectedEventListSchema,
  connectedEventResultSchema,
  type ConnectedEvent,
  type EventRsvpResult,
} from "../../features/events/contracts";

type RpcEnvelope = {
  ok: boolean;
  changed?: boolean;
  code?: string;
  event?: { id?: string; communityId?: string; slug?: string };
  rsvp?: { eventId?: string; status?: string };
};

function unwrap(data: Json | null): RpcEnvelope {
  return (data ?? { ok: false, code: "unavailable" }) as unknown as RpcEnvelope;
}

export type EventListResult = Readonly<{
  ok: boolean;
  code?: string;
  events: readonly ConnectedEvent[];
  returned: number;
}>;

export type SingleEventResult = Readonly<{
  ok: boolean;
  code?: string;
  event: ConnectedEvent | null;
}>;

/**
 * Event persistence. Every command is caller-bound in the database (`auth.uid()` is derived inside the
 * function); this repository adds no privilege of its own. Reads are scoped by the database's community
 * read model and by RLS.
 */
export class EventsRepository {
  constructor(private readonly client: SupabaseClient<Database>) {}

  async createEvent(
    input: {
      communityId: string;
      title: string;
      description: string;
      startAt: string;
      endAt: string | null;
      timezone: string;
      location: string | null;
      meetingUrl: string | null;
      kind: string;
      capacity: number | null;
      recurrence: string | null;
      reminderEnabled: boolean;
    },
    requestId: string,
  ): Promise<RpcEnvelope> {
    const { data, error } = await this.client.rpc("create_event", {
      p_community_id: input.communityId,
      p_title: input.title,
      p_description: input.description,
      p_start_at: input.startAt,
      p_end_at: input.endAt,
      p_timezone: input.timezone,
      p_location: input.location,
      p_meeting_url: input.meetingUrl,
      p_kind: input.kind,
      p_capacity: input.capacity,
      p_recurrence: input.recurrence,
      p_reminder_enabled: input.reminderEnabled,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async updateEvent(
    input: {
      eventId: string;
      title: string;
      description: string;
      startAt: string;
      endAt: string | null;
      timezone: string;
      location: string | null;
      meetingUrl: string | null;
      kind: string;
      capacity: number | null;
      recurrence: string | null;
      reminderEnabled: boolean;
    },
    requestId: string,
  ): Promise<RpcEnvelope> {
    const { data, error } = await this.client.rpc("update_event", {
      p_event_id: input.eventId,
      p_title: input.title,
      p_description: input.description,
      p_start_at: input.startAt,
      p_end_at: input.endAt,
      p_timezone: input.timezone,
      p_location: input.location,
      p_meeting_url: input.meetingUrl,
      p_kind: input.kind,
      p_capacity: input.capacity,
      p_recurrence: input.recurrence,
      p_reminder_enabled: input.reminderEnabled,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async setStatus(eventId: string, status: string, requestId: string): Promise<RpcEnvelope> {
    const { data, error } = await this.client.rpc("set_event_status", {
      p_event_id: eventId,
      p_status: status,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async deleteEvent(eventId: string, requestId: string): Promise<RpcEnvelope> {
    const { data, error } = await this.client.rpc("delete_event", {
      p_event_id: eventId,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async setRsvp(eventId: string, status: string, requestId: string): Promise<RpcEnvelope> {
    const { data, error } = await this.client.rpc("set_event_rsvp", {
      p_event_id: eventId,
      p_status: status,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  /** Create or update an external live session (Zoom / Meet / YouTube / Teams / other). */
  async saveLiveSession(
    input: {
      sessionId: string | null;
      communityId: string;
      title: string;
      description: string;
      kind: string;
      provider: string;
      meetingUrl: string | null;
      startAt: string;
      endAt: string | null;
      durationMinutes: number | null;
      timezone: string;
      visibility: string;
      membersOnly: boolean;
      registrationRequired: boolean;
      capacity: number | null;
      status: string;
      reminderOffsets: number[];
    },
    requestId: string,
  ): Promise<RpcEnvelope> {
    const { data, error } = await this.client.rpc("creator_save_live_session", {
      p_session_id: input.sessionId,
      p_community_id: input.communityId,
      p_title: input.title,
      p_description: input.description,
      p_kind: input.kind,
      p_provider: input.provider,
      p_meeting_url: input.meetingUrl,
      p_start_at: input.startAt,
      p_end_at: input.endAt,
      p_duration_minutes: input.durationMinutes,
      p_timezone: input.timezone,
      p_visibility: input.visibility,
      p_members_only: input.membersOnly,
      p_registration_required: input.registrationRequired,
      p_capacity: input.capacity,
      p_status: input.status,
      p_reminder_offsets: input.reminderOffsets,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async setLiveSessionStatus(
    sessionId: string,
    status: string,
    requestId: string,
  ): Promise<RpcEnvelope> {
    const { data, error } = await this.client.rpc("creator_set_live_session_status", {
      p_session_id: sessionId,
      p_status: status,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async deleteLiveSession(sessionId: string, requestId: string): Promise<RpcEnvelope> {
    const { data, error } = await this.client.rpc("creator_delete_live_session", {
      p_session_id: sessionId,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async listCommunityEvents(communityId: string, limit = 100): Promise<EventListResult> {
    const { data, error } = await this.client.rpc("list_community_events", {
      p_community_id: communityId,
      p_limit: limit,
    });
    if (error) throw error;
    const parsed = connectedEventListSchema.safeParse(data ?? null);
    if (!parsed.success) return { ok: false, code: "unavailable", events: [], returned: 0 };
    return {
      ok: parsed.data.ok,
      ...(parsed.data.code ? { code: parsed.data.code } : {}),
      events: parsed.data.events,
      returned: parsed.data.returned ?? parsed.data.events.length,
    };
  }

  async getEvent(eventId: string): Promise<SingleEventResult> {
    const { data, error } = await this.client.rpc("get_event", { p_event_id: eventId });
    if (error) throw error;
    const parsed = connectedEventResultSchema.safeParse(data ?? null);
    if (!parsed.success) return { ok: false, code: "unavailable", event: null };
    return {
      ok: parsed.data.ok,
      ...(parsed.data.code ? { code: parsed.data.code } : {}),
      event: parsed.data.event,
    };
  }

  /** Public, anon-readable upcoming events for a published, listed, public community. No meeting URL. */
  async listPublicEvents(communityId: string, limit = 12): Promise<EventListResult> {
    const { data, error } = await this.client.rpc("community_public_events", {
      p_community_id: communityId,
      p_limit: limit,
    });
    if (error) throw error;
    const parsed = connectedEventListSchema.safeParse(data ?? null);
    if (!parsed.success) return { ok: false, code: "unavailable", events: [], returned: 0 };
    return {
      ok: parsed.data.ok,
      ...(parsed.data.code ? { code: parsed.data.code } : {}),
      events: parsed.data.events,
      returned: parsed.data.returned ?? parsed.data.events.length,
    };
  }

  /** Extract the RPC `rsvp` envelope into the typed RSVP result the UI expects. */
  static toRsvpResult(envelope: RpcEnvelope): EventRsvpResult {
    const status = envelope.rsvp?.status;
    return {
      status:
        status === "going" ||
        status === "interested" ||
        status === "waitlist" ||
        status === "cancelled"
          ? status
          : "cancelled",
      changed: envelope.changed === true,
    };
  }
}
