import { createServerFn } from "@tanstack/react-start";
import { nonThrowingTypedPassthrough } from "../shared/contracts";
import { withSafeHandler } from "../shared/safe-handler";
import {
  communityIdQuerySchema,
  createEventSchema,
  deleteEventSchema,
  deleteLiveSessionSchema,
  eventIdQuerySchema,
  liveSessionSaveSchema,
  liveSessionStatusSchema,
  setEventRsvpSchema,
  setEventStatusSchema,
  updateEventSchema,
} from "./contracts";

export const getCommunityEvents = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(communityIdQuerySchema, async ({ data }) => {
      const { getCommunityEvents: read } =
        await import("../../server/services/events.service.server");
      return read(data.communityId);
    }),
  );

export const getEvent = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(eventIdQuerySchema, async ({ data }) => {
      const { getEvent: read } = await import("../../server/services/events.service.server");
      return read(data.eventId);
    }),
  );

export const getPublicCommunityEvents = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(communityIdQuerySchema, async ({ data }) => {
      const { getPublicCommunityEvents: read } =
        await import("../../server/services/events.service.server");
      return read(data.communityId);
    }),
  );

export const createEvent = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(createEventSchema, async ({ data, requestId }) => {
      const { createEvent: create } = await import("../../server/services/events.service.server");
      return create(data, requestId);
    }),
  );

export const updateEvent = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(updateEventSchema, async ({ data, requestId }) => {
      const { updateEvent: update } = await import("../../server/services/events.service.server");
      return update(data, requestId);
    }),
  );

export const setEventStatus = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(setEventStatusSchema, async ({ data, requestId }) => {
      const { setEventStatus: set } = await import("../../server/services/events.service.server");
      return set(data.eventId, data.status, requestId);
    }),
  );

export const deleteEvent = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(deleteEventSchema, async ({ data, requestId }) => {
      const { deleteEvent: remove } = await import("../../server/services/events.service.server");
      return remove(data.eventId, requestId);
    }),
  );

export const setEventRsvp = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(setEventRsvpSchema, async ({ data, requestId }) => {
      const { setEventRsvp: set } = await import("../../server/services/events.service.server");
      return set(data.eventId, data.status, requestId);
    }),
  );

export const saveLiveSession = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(liveSessionSaveSchema, async ({ data, requestId }) => {
      const { saveLiveSession: save } = await import("../../server/services/events.service.server");
      return save(data, requestId);
    }),
  );

export const setLiveSessionStatus = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(liveSessionStatusSchema, async ({ data, requestId }) => {
      const { setLiveSessionStatus: set } =
        await import("../../server/services/events.service.server");
      return set(data.sessionId, data.status, requestId);
    }),
  );

export const deleteLiveSession = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(deleteLiveSessionSchema, async ({ data, requestId }) => {
      const { deleteLiveSession: remove } =
        await import("../../server/services/events.service.server");
      return remove(data.sessionId, requestId);
    }),
  );
