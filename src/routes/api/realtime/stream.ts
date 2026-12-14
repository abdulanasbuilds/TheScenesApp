import { createFileRoute } from "@tanstack/react-router";
import {
  DEFAULT_HEARTBEAT_MS,
  DEFAULT_MAX_LIFETIME_MS,
  DEFAULT_TICK_MS,
  createViewerChangeTail,
} from "../../../features/realtime/stream-core";

/**
 * Real-time delivery stream (Server-Sent Events).
 *
 * The application keeps auth in an httpOnly cookie, so the browser has no Supabase token and cannot
 * subscribe to Postgres changes as the signed-in user. This route authenticates with that same
 * cookie, then pushes a content-free "changed" signal when the viewer's conversations or
 * notifications actually change. The client listens and re-reads through the normal caller-bound
 * server functions, so a new message or notification appears without a manual refresh — and only
 * the viewer's own rows can ever trigger a signal.
 *
 * The stream is deliberately bounded: it rotates after ~55 s so a long-lived connection cannot
 * outlive its access token. `EventSource` reconnects automatically, and the `retry:` hint keeps the
 * reconnect gentle on a low-bandwidth link. An anonymous caller receives 401.
 *
 * The polling/emit loop lives in `features/realtime/stream-core.ts` so its behaviour can be tested
 * directly; this file only wires HTTP to it.
 */
export const Route = createFileRoute("/api/realtime/stream")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { openViewerSyncSession, readViewerSyncSignature } =
          await import("../../../server/services/realtime.service.server");

        const unauthorized = () =>
          new Response(null, { status: 401, headers: { "cache-control": "no-store" } });

        let session;
        try {
          session = await openViewerSyncSession();
        } catch {
          // Not configured (fixture mode) or an unavailable auth service: answer as unauthenticated
          // rather than leaking an internal error.
          return unauthorized();
        }
        if (!session) return unauthorized();

        let cursor: string;
        try {
          cursor = await readViewerSyncSignature(session);
        } catch {
          return new Response(null, { status: 503, headers: { "cache-control": "no-store" } });
        }

        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            const tail = createViewerChangeTail({
              initialCursor: cursor,
              readSignature: () => readViewerSyncSignature(session),
              sink: (chunk) => controller.enqueue(encoder.encode(chunk)),
              onClose: () => {
                try {
                  controller.close();
                } catch {
                  // The client already disconnected; nothing to close.
                }
              },
              tickMs: DEFAULT_TICK_MS,
              heartbeatMs: DEFAULT_HEARTBEAT_MS,
              maxLifetimeMs: DEFAULT_MAX_LIFETIME_MS,
            });
            request.signal.addEventListener("abort", () => tail.stop());
            tail.start();
          },
        });

        return new Response(stream, {
          headers: {
            "content-type": "text/event-stream; charset=utf-8",
            "cache-control": "no-store, no-transform",
            "x-accel-buffering": "no",
          },
        });
      },
    },
  },
});
