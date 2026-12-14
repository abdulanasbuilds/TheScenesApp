import { useEffect, useRef } from "react";
import { LIVE_UPDATE_EVENT } from "./contracts";

/**
 * Subscribe to the server's real-time delivery stream and call `onUpdate` whenever the viewer's
 * conversations or notifications change.
 *
 * The endpoint is a Server-Sent Events stream authenticated by the session cookie, so this replaces
 * the previous polling timer with genuine server push: a new message or notification wakes the page
 * within a tick instead of on a slow interval. It stays cheap on a low-bandwidth link — one idle
 * heartbeat at a time — and shares one connection across the whole page.
 *
 * A few defensive behaviours matter in production:
 *  - the update handler is held in a ref, so re-renders never re-open the connection;
 *  - the browser reconnects on its own after the server rotates the stream (~55 s);
 *  - after repeated connection failures it stops retrying and relies on window focus, so a
 *    misconfigured deployment never hammers a broken endpoint.
 */
export function useLiveUpdates(enabled: boolean, onUpdate: () => void): void {
  const onUpdateRef = useRef(onUpdate);

  useEffect(() => {
    onUpdateRef.current = onUpdate;
  }, [onUpdate]);

  useEffect(() => {
    if (!enabled) return;
    if (typeof window === "undefined" || typeof EventSource === "undefined") return;

    let source: EventSource | null = null;
    let failures = 0;

    const connect = () => {
      source = new EventSource("/api/realtime/stream", { withCredentials: true });

      source.addEventListener("open", () => {
        failures = 0;
      });

      source.addEventListener(LIVE_UPDATE_EVENT, () => {
        onUpdateRef.current();
      });

      source.addEventListener("error", () => {
        failures += 1;
        if (failures >= 5 && source) {
          source.close();
          source = null;
        }
      });
    };

    connect();

    const refreshOnFocus = () => {
      if (document.visibilityState === "visible") onUpdateRef.current();
    };
    window.addEventListener("focus", refreshOnFocus);
    document.addEventListener("visibilitychange", refreshOnFocus);

    return () => {
      source?.close();
      source = null;
      window.removeEventListener("focus", refreshOnFocus);
      document.removeEventListener("visibilitychange", refreshOnFocus);
    };
  }, [enabled]);
}
