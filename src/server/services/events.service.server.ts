import "@tanstack/react-start/server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../../db/database.types";
import { applyPrivateNoStoreResponse } from "../http/errors.server";
import {
  EventsRepository,
  type EventListResult,
  type SingleEventResult,
} from "../repositories/events.repository.server";
import { getVerifiedPrincipal } from "../supabase/auth.server";
import { createRequestSupabaseClient } from "../supabase/server-client.server";
import { PublicAppError } from "../../features/shared/safe-handler";
import { assertRateLimit, consumeRateLimit } from "../security/rate-limit.server";
import type {
  CreateEventInput,
  EventMutationResult,
  EventRsvpResult,
  LiveSessionSaveInput,
  UpdateEventInput,
} from "../../features/events/contracts";

type EventsContext = Readonly<{
  repo: EventsRepository;
  userId: string;
  client: SupabaseClient<Database>;
}>;

/** Map a bounded database code onto the public, non-leaking error envelope. */
function mapFailure(code: string | undefined, message = "Event"): PublicAppError {
  switch (code) {
    case "not_authenticated":
      return new PublicAppError("UNAUTHENTICATED", "Sign in to continue.");
    case "forbidden":
      return new PublicAppError(
        "FORBIDDEN",
        `You do not have access to this ${message.toLowerCase()}.`,
      );
    case "not_found":
      return new PublicAppError("NOT_FOUND", `That ${message.toLowerCase()} no longer exists.`);
    case "invalid":
      return new PublicAppError(
        "UNAVAILABLE",
        "Some event details are invalid. Review the form and try again.",
      );
    default:
      return new PublicAppError("UNAVAILABLE", "Could not save your changes. Please try again.");
  }
}

async function requireMember(message: string): Promise<EventsContext> {
  applyPrivateNoStoreResponse();
  const principal = await getVerifiedPrincipal();
  if (!principal) throw new PublicAppError("UNAUTHENTICATED", message);
  const client = createRequestSupabaseClient();
  return { repo: new EventsRepository(client), userId: principal.userId, client };
}

async function requireWriter(message: string): Promise<EventsContext> {
  const context = await requireMember(message);
  assertRateLimit(
    await consumeRateLimit("creator-write", context.userId),
    "Please wait a moment before making more changes.",
  );
  return context;
}

function mutationGuard(result: { ok: boolean; code?: string }): void {
  if (!result.ok) throw mapFailure(result.code);
}

/* ------------------------------------------------------------------ reads */

export async function getCommunityEvents(communityId: string): Promise<EventListResult> {
  const { repo } = await requireMember("Sign in to view events.");
  const result = await repo.listCommunityEvents(communityId);
  if (!result.ok) throw mapFailure(result.code);
  return result;
}

export async function getEvent(eventId: string): Promise<SingleEventResult> {
  const { repo } = await requireMember("Sign in to view this event.");
  const result = await repo.getEvent(eventId);
  if (!result.ok) throw mapFailure(result.code);
  return result;
}

/** Public upcoming events for a community page. Never throws for an unlisted/private community. */
export async function getPublicCommunityEvents(communityId: string): Promise<EventListResult> {
  applyPrivateNoStoreResponse();
  return new EventsRepository(createRequestSupabaseClient()).listPublicEvents(communityId);
}

/* ------------------------------------------------------------------ writes */

export async function createEvent(
  input: CreateEventInput,
  requestId: string,
): Promise<EventMutationResult> {
  const { repo } = await requireWriter("Sign in to create an event.");
  const envelope = await repo.createEvent(input, requestId);
  mutationGuard(envelope);
  return {
    changed: envelope.changed === true,
    ...(envelope.event?.id ? { eventId: envelope.event.id } : {}),
    ...(envelope.event?.slug ? { slug: envelope.event.slug } : {}),
  };
}

export async function updateEvent(
  input: UpdateEventInput,
  requestId: string,
): Promise<EventMutationResult> {
  const { repo } = await requireWriter("Sign in to update this event.");
  const envelope = await repo.updateEvent(input, requestId);
  mutationGuard(envelope);
  return { changed: envelope.changed === true, eventId: input.eventId };
}

export async function setEventStatus(
  eventId: string,
  status: "scheduled" | "cancelled" | "completed",
  requestId: string,
): Promise<EventMutationResult> {
  const { repo } = await requireWriter("Sign in to update this event.");
  const envelope = await repo.setStatus(eventId, status, requestId);
  mutationGuard(envelope);
  return { changed: envelope.changed === true, eventId };
}

/* --------------------------------------------------------- live sessions */

export async function saveLiveSession(
  input: LiveSessionSaveInput,
  requestId: string,
): Promise<EventMutationResult> {
  const { repo } = await requireWriter("Sign in to schedule a session.");
  const envelope = await repo.saveLiveSession(input, requestId);
  mutationGuard(envelope);
  return {
    changed: envelope.changed === true,
    ...(envelope.event?.id ? { eventId: envelope.event.id } : {}),
    ...(envelope.event?.slug ? { slug: envelope.event.slug } : {}),
  };
}

export async function setLiveSessionStatus(
  sessionId: string,
  status: "draft" | "scheduled" | "live" | "completed" | "cancelled",
  requestId: string,
): Promise<EventMutationResult> {
  const { repo } = await requireWriter("Sign in to update this session.");
  const envelope = await repo.setLiveSessionStatus(sessionId, status, requestId);
  mutationGuard(envelope);
  return { changed: envelope.changed === true, eventId: sessionId };
}

export async function deleteLiveSession(
  sessionId: string,
  requestId: string,
): Promise<EventMutationResult> {
  const { repo } = await requireWriter("Sign in to remove this session.");
  const envelope = await repo.deleteLiveSession(sessionId, requestId);
  mutationGuard(envelope);
  return { changed: envelope.changed === true, eventId: sessionId };
}

export async function deleteEvent(
  eventId: string,
  requestId: string,
): Promise<EventMutationResult> {
  const { repo } = await requireWriter("Sign in to remove this event.");
  const envelope = await repo.deleteEvent(eventId, requestId);
  mutationGuard(envelope);
  return { changed: envelope.changed === true, eventId };
}

export async function setEventRsvp(
  eventId: string,
  status: "going" | "interested" | "cancelled",
  requestId: string,
): Promise<EventRsvpResult> {
  const { repo } = await requireWriter("Sign in to RSVP.");
  const envelope = await repo.setRsvp(eventId, status, requestId);
  mutationGuard(envelope);
  return EventsRepository.toRsvpResult(envelope);
}
