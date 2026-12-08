import { expect, test, type Page } from "@playwright/test";
import { waitForApp } from "./helpers";

/**
 * Feedback form (ADR-049, Notion under ADR-054) — UI acceptance in local-preview mode.
 *
 * The Notion success path needs a private database and an internal integration token, which are never
 * present in a local run, so the server-side Notion contract (properties, marker, retry and error
 * classification) is covered by the unit suite with a mocked `fetch`. This browser spec proves the
 * user-facing form, validation and honest success/failure copy against the deterministic in-memory
 * provider, without any credentials.
 *
 * The fixture suite runs every spec on desktop and mobile against one server, and the real
 * `feedback` policy allows only a handful of submissions per hour per client. The success case
 * therefore submits exactly once (desktop), while the purely client-side validation cases run on both
 * viewports and never reach the server.
 *
 * It is skipped only when a real Notion channel is selected, so the default fixture sweep stays green:
 *
 *   bun run test:e2e e2e/feedback-form.spec.ts
 */
const enabled = process.env.FEEDBACK_PROVIDER !== "notion";

// Vite's dev-server SSR graph occasionally throws a one-off ReferenceError on the very first
// evaluation of the lazily imported feedback server function. A single retry keeps the browser
// check stable; the product code path is the same one the unit suite covers.
test.describe.configure({ retries: 1 });

test.skip(
  enabled === false,
  "Set FEEDBACK_PROVIDER=memory (the default) to run the local-preview browser checks.",
);

// The first load compiles the feedback server function, which can take longer than the global
// 20-second expect timeout on a cold dev server.
const SLOW = { timeout: 90_000 } as const;

const previewBadge = (page: Page) => page.getByText("Local preview", { exact: true });

test("submits one note with an optional reply address and reports a local preview honestly", async ({
  page,
}, testInfo) => {
  // One server-side submission per run: a second would consume the same hourly budget the real
  // `feedback` rate limit protects. The mobile layout is covered by the responsive route sweep.
  test.skip(
    testInfo.project.name.includes("mobile"),
    "The single local-preview submission runs once; mobile layout is covered elsewhere.",
  );

  await page.goto("/help");

  await expect(page.getByRole("heading", { name: "Send feedback" })).toBeVisible(SLOW);
  // The badge appears only after hydration, which guarantees the submit handler is attached.
  await expect(previewBadge(page)).toBeVisible(SLOW);

  await page.getByLabel("Category").selectOption("bug");
  await page.getByLabel("Subject").fill("Course enrollment problem");
  await page.getByLabel("Email (optional)").fill("member@example.com");
  await page.getByLabel("What should we know?").fill("The enroll button does nothing on mobile.");
  await page.getByRole("button", { name: "Send feedback" }).click();

  await expect(page.getByText("Saved to the local preview")).toBeVisible(SLOW);
});

test("rejects an invalid reply address before sending", async ({ page }) => {
  await page.goto("/help");

  await expect(previewBadge(page)).toBeVisible(SLOW);
  await page.getByLabel("Subject").fill("Course enrollment problem");
  await page.getByLabel("Email (optional)").fill("not-an-email");
  await page.getByLabel("What should we know?").fill("The enroll button does nothing on mobile.");
  await page.getByRole("button", { name: "Send feedback" }).click();

  await expect(page.getByText(/Enter a valid email address/i)).toBeVisible(SLOW);
});

test("blocks an empty submission before it reaches the server", async ({ page }) => {
  await page.goto("/help");

  await expect(previewBadge(page)).toBeVisible(SLOW);
  await page.getByRole("button", { name: "Send feedback" }).click();

  await expect(page.getByText(/Add a short subject of at least 3 characters/i)).toBeVisible(SLOW);
});

test("signed-in members can reach the feedback form from the app shell", async ({ page }) => {
  await page.goto("/login");
  await waitForApp(page);
  await page.getByRole("button", { name: "Log in to preview" }).click();

  await expect(page).toHaveURL(/\/home$/, SLOW);
  await expect(page.getByRole("heading", { name: "Welcome back, Preview." })).toBeVisible(SLOW);

  // One visible link per viewport: the sidebar footer on desktop, the header icon below `lg`.
  // Hidden duplicates are excluded from the accessibility tree, so this resolves to exactly one.
  const cta = page.getByRole("link", { name: "Send feedback" });
  await expect(cta).toHaveCount(1, SLOW);
  await cta.click();

  await expect(page).toHaveURL(/\/help#feedback$/, SLOW);
  await expect(page.getByRole("heading", { name: "Send feedback" })).toBeVisible(SLOW);
});

test("links to the feedback form from the public footer", async ({ page }) => {
  await page.goto("/help");

  const link = page.getByRole("link", { name: "Send feedback" }).last();
  await expect(link).toBeVisible(SLOW);
  await link.click();
  await expect(page).toHaveURL(/#feedback$/, SLOW);
});
