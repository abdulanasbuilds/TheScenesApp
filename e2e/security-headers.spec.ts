import { expect, test } from "@playwright/test";

/**
 * Response-hardening contract.
 *
 * The middleware in `src/middleware/security-headers.ts` applies to every document response, so
 * these assertions hold in fixture, local and production modes alike. They are intentionally
 * server-side checks (via `request`) rather than visual ones.
 */

const PATHS = ["/", "/explore", "/login", "/register", "/help"];

test.describe("security response headers", () => {
  for (const path of PATHS) {
    test(`${path} carries the baseline security headers`, async ({ request }) => {
      const response = await request.get(path);
      expect(response.status()).toBeLessThan(400);
      const headers = response.headers();

      expect(headers["x-content-type-options"]).toBe("nosniff");
      expect(headers["x-frame-options"]).toBe("DENY");
      expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");

      const csp = headers["content-security-policy"] ?? "";
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("object-src 'none'");
      expect(csp).toContain("base-uri 'self'");
      expect(csp).not.toContain("unsafe-eval");

      expect(headers["permissions-policy"] ?? "").toContain("camera=()");
    });
  }
});
