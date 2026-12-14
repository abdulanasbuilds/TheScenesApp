import "@tanstack/react-start/server-only";
import { getPostHogClient } from "./posthog-server";

/**
 * Dedicated PostHog log exporter for the server. Only lines emitted through `emitPostHogLog` leave
 * the process; the app's existing logging (`logServerEvent`, `console.*`) is intentionally not
 * exported. Callers pass non-secret, non-personal attributes only (enums, booleans, counts).
 *
 * Emitting never blocks or fails the caller: delivery is fire-and-forget, a missing PostHog token is
 * a no-op, and any error is swallowed.
 */
export type PostHogLogLevel = "info" | "warn" | "error";

export function emitPostHogLog(
  level: PostHogLogLevel,
  body: string,
  attributes: Record<string, string | number | boolean> = {},
): void {
  void (async () => {
    try {
      const posthog = getPostHogClient();
      if (!posthog) return;
      posthog.logger[level](body, attributes);
      await posthog.flush().catch(() => {});
    } catch {
      // Log export must never affect the app's own work.
    }
  })();
}
