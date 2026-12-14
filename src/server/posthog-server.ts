import "@tanstack/react-start/server-only";
import { PostHog } from "posthog-node";
import { readRuntimeEnv } from "@/server/runtime-env.server";

let posthogClient: PostHog | null = null;
let hasWarnedMissingToken = false;

/**
 * Server-side PostHog singleton. Returns null when the project token is not configured so a missing
 * key never breaks the app. Callers must `await posthog.flush().catch(() => {})` after capturing in a
 * short-lived request handler.
 */
export function getPostHogClient(): PostHog | null {
  const env = readRuntimeEnv();
  const token = env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN?.trim();

  if (!token) {
    if (!import.meta.env.PROD && env.NODE_ENV !== "production" && !hasWarnedMissingToken) {
      hasWarnedMissingToken = true;
      console.warn(
        "VITE_PUBLIC_POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This warning stops appearing once VITE_PUBLIC_POSTHOG_PROJECT_TOKEN is configured",
      );
    }
    return null;
  }

  if (!posthogClient) {
    posthogClient = new PostHog(token, {
      host: env.VITE_PUBLIC_POSTHOG_HOST?.trim() || "https://us.i.posthog.com",
      flushAt: 1,
      flushInterval: 0,
      requestTimeout: 2000,
      fetchRetryCount: 0,
      enableExceptionAutocapture: true,
      // Native PostHog log capture (posthog-node >= 5.65). Only lines emitted through
      // `posthog.logger` by src/server/posthog-logs.server.ts are exported; the app's own
      // console/logServerEvent output is not routed here.
      logs: { serviceName: "thescenes-app" },
    });
  }
  return posthogClient;
}
