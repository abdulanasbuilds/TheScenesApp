import { createFileRoute } from "@tanstack/react-router";
import { encodeSseEvent, encodeSseHeartbeat } from "../../../features/realtime/contracts";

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
 */

const TICK_MS = 1_500;
const HEARTBEAT_MS = 15_000;
const MAX_LIFETIME_MS = 55_000;

export const Route = createFileRoute("/api/realtime/stream")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { openViewerSyncSession, readViewerSyncSignature } =
          await import("../../../server/services/realtime.service.server");

        let session;
        try {
          session = await openViewerSyncSession();
        } catch {
          // Not configured (fixture mode) or an unavailable auth service: answer as unauthenticated
          // rather than leaking an internal error.
          return new Response(null, { status: 401, headers: { "cache-control": "no-store" } });
        }
        if (!session) {
          return new Response(null, { status: 401, headers: { "cache-control": "no-store" } });
        }

        const encoder = new TextEncoder();
        let cursor: string;
        try {
          cursor = await readViewerSyncSignature(session);
        } catch {
          return new Response(null, { status: 503, headers: { "cache-control": "no-store" } });
        }

        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            let closed = false;
            const handles: {
              tick?: ReturnType<typeof setInterval>;
              heartbeat?: ReturnType<typeof setInterval>;
              life?: ReturnType<typeof setTimeout>;
            } = {};

            const send = (chunk: string) => {
              if (closed) return;
              try {
                controller.enqueue(encoder.encode(chunk));
              } catch {
                closed = true;
              }
            };

            const stop = () => {
              if (closed) return;
              closed = true;
              if (handles.tick) clearInterval(handles.tick);
              if (handles.heartbeat) clearInterval(handles.heartbeat);
              if (handles.life) clearTimeout(handles.life);
              try {
                controller.close();
              } catch {
                // The client already disconnected; nothing to close.
              }
            };

            send("retry: 3000\n\n");
            send(encodeSseEvent("ready", { cursor }));

            handles.tick = setInterval(() => {
              void (async () => {
                if (closed) return;
                try {
                  const next = await readViewerSyncSignature(session);
                  if (next !== cursor) {
                    cursor = next;
                    send(encodeSseEvent("update", { cursor }));
                  }
                } catch {
                  // A transient read failure must not tear down the stream; the next tick retries.
                }
              })();
            }, TICK_MS);

            handles.heartbeat = setInterval(() => send(encodeSseHeartbeat()), HEARTBEAT_MS);

            handles.life = setTimeout(() => {
              send(encodeSseEvent("bye", { reason: "rotate" }));
              stop();
            }, MAX_LIFETIME_MS);

            request.signal.addEventListener("abort", stop);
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
