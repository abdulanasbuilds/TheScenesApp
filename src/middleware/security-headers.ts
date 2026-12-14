import { createMiddleware } from "@tanstack/react-start";

/**
 * Baseline security response headers.
 *
 * These are set on every document and server-function response. The policy is deliberately
 * conservative but compatible with the production bundle:
 *
 * - No external script origins are allowed except PostHog (`*.posthog.com`, for the lazy-loaded SDK
 *   bundles); otherwise only same-origin scripts and the inline bootstrapping scripts that TanStack
 *   Start emits are permitted.
 * - Connections are limited to the same origin, the Supabase project (REST + realtime) and PostHog
 *   (`*.posthog.com`, event ingestion and project configuration).
 * - The app may be framed by nobody (`frame-ancestors 'none'`), cannot be used as a base URL
 *   (`base-uri 'self'`), and cannot submit forms to a third party (`form-action 'self'`).
 * - Plugins, objects and embedded frames are blocked; images, fonts and media may be served from
 *   the same origin, data/blob URLs and HTTPS (creator resources are external HTTPS links).
 *
 * HSTS is only emitted on HTTPS responses so local HTTP development is unaffected.
 */

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "content-security-policy": [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://*.posthog.com",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "media-src 'self' blob: https:",
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.posthog.com",
    "worker-src 'self' blob:",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; "),
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
};

const HSTS = "max-age=63072000; includeSubDomains; preload";

export function applySecurityHeaders(headers: Headers, secure: boolean): void {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(name, value);
  }
  if (secure) headers.set("strict-transport-security", HSTS);
}

export const securityHeadersMiddleware = createMiddleware().server(async ({ request, next }) => {
  const result = await next();
  const secure = new URL(request.url).protocol === "https:";
  applySecurityHeaders(result.response.headers, secure);
  return result;
});
