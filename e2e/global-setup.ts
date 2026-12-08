import { chromium } from "@playwright/test";

/**
 * Warms the Vite dev server before the parallel fixture suite starts.
 *
 * Vite transforms route modules on demand. Without a warm-up, the first worker can reach a route
 * before its client bundle is transformed and pay that cost while a test is waiting for hydration,
 * which produced rare cold-start timeouts in the full run. Visiting each primary route once here
 * pre-populates the module graph so the suite itself starts from a warm server.
 *
 * The warm-up is best-effort: if a route is slow or unavailable the real tests still assert
 * behaviour, so a warm-up miss must never fail the run.
 */

const PORT = Number(process.env.PORT ?? 5000);
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${PORT}`;

const WARM_ROUTES = [
  "/",
  "/explore",
  "/search",
  "/help",
  "/login",
  "/forgot-password",
  "/reset-password",
];

export default async function globalSetup(): Promise<void> {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    for (const route of WARM_ROUTES) {
      try {
        await page.goto(`${baseURL}${route}`, { waitUntil: "load", timeout: 30_000 });
        await page.waitForSelector("html[data-app-ready='true']", { timeout: 30_000 });
      } catch {
        // Best-effort warm-up only.
      }
    }
    await context.close();
  } finally {
    await browser.close();
  }
}
