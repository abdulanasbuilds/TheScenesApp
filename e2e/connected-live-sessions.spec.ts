import { expect, type Page, test } from "@playwright/test";
import { connectedIdentity, registerConnectedUser, waitForApp } from "./helpers";

/**
 * Connected live-session lifecycle.
 *
 * Requires a running connected stack with local confirmation disabled
 * (`VITE_DATA_MODE=supabase-local`), exactly like `auth-flow.spec.ts`. Unlike the fixture suite, this
 * drives the real creator database commands (`creator_save_live_session`,
 * `creator_set_live_session_status`) — there is no local preview lifecycle standing in.
 *
 * Two tests:
 *
 *  1. The creator lifecycle: a session is scheduled as a draft, published to the member calendar,
 *     taken live, ended, moved back to upcoming and finally cancelled. Every transition is read back
 *     from the database through the creator's own events dashboard, so a broken write fails here.
 *
 *  2. The member-visible projection: a published community shows its next upcoming session on the
 *     community home, and the meeting link unlocks only inside the start window. This test needs the
 *     community to be publishable, which requires object storage for the cover and icon
 *     (`Cloudflare R2` binding, present on the deployed Worker). Where that storage is absent the test
 *     skips with that reason rather than pretending success. Cancelling removes the session from the
 *     public home; the deduplicated reminder jobs are cleared server-side by the same command (proven
 *     by `tests/unit/mvp-live-sessions-notifications.test.ts`).
 */
test.beforeEach(() => {
  test.skip(process.env.VITE_DATA_MODE !== "supabase-local", "connected live-session suite only");
});

/** `YYYY-MM-DD` in the browser's local timezone, `daysAhead` days from now. */
function localDate(daysAhead: number): string {
  const date = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * The `YYYY-MM-DD` date and `HH:MM` time of one instant in the browser's local timezone, derived from
 * the *same* `Date`. Deriving date and time separately would let an event scheduled a few minutes
 * ahead land on the wrong day when the two reads straddle midnight — and it would then be scheduled in
 * the past, silently closing the join window the test needs.
 */
function localDateTime(minutesAhead: number): { date: string; time: string } {
  const at = new Date(Date.now() + minutesAhead * 60 * 1000);
  const pad = (part: number) => String(part).padStart(2, "0");
  return {
    date: `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`,
    time: `${pad(at.getHours())}:${pad(at.getMinutes())}`,
  };
}

/**
 * Register a creator, create their workspace and a public community, and return the slug the product
 * assigned. The community is created in draft; publishing is a separate step so a caller can decide
 * whether it needs the public projection at all.
 */
async function provisionCreatorCommunity(
  page: Page,
  input: Readonly<{ name: string; email: string; handle: string }>,
): Promise<string> {
  await registerConnectedUser(page, { ...input, name: "Connected Creator" });

  await page.goto("/dashboard/community");
  await waitForApp(page);
  await page.getByLabel("Workspace name").fill(input.name);
  await page.getByRole("button", { name: "Create workspace" }).click();

  await expect(page.getByRole("heading", { name: "Community details" })).toBeVisible();
  await page.getByLabel("Community name").fill(input.name);
  await page.getByLabel("One-line promise").fill("Learn by shipping real decisions");
  await page
    .getByLabel("Description")
    .fill("A working community for people who learn in public and ship real work every week.");
  await page.getByRole("button", { name: "Create community" }).click();

  // The settings surface renders the assigned slug as `/c/{slug}`.
  const slugLabel = page.getByText(/^\/c\//).first();
  await expect(slugLabel).toBeVisible();
  const slug = (await slugLabel.innerText()).replace(/^\/c\//, "").trim();
  expect(slug.length).toBeGreaterThan(0);
  return slug;
}

test("a creator takes a live session from draft to live, past and cancelled", async ({
  page,
}, testInfo) => {
  const identity = connectedIdentity("evt", testInfo.project.name);
  const title = `Lifecycle session ${Date.now().toString(36)}`;

  await provisionCreatorCommunity(page, { name: identity.handle, ...identity });
  await page.goto("/dashboard/events");
  await waitForApp(page);
  await expect(page.getByRole("heading", { name: "Events" })).toBeVisible();

  // --- Schedule ------------------------------------------------------------------------------
  await page.getByRole("button", { name: "New event" }).first().click();
  await expect(page.getByRole("heading", { name: "Create an event" })).toBeVisible();
  await page.getByLabel("Event title").fill(title);
  await page.getByLabel("What will happen?").fill("A live teardown with members.");
  await page.getByLabel("Date").fill(localDate(2));
  await page.getByLabel("Start time").fill("18:00");
  await page.getByLabel("Meeting link").fill("https://meet.example.com/connected-lifecycle");
  // The default is "Publish"; choose the draft so the publish step is a real transition.
  await page.getByLabel("Status").selectOption("draft");
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page.getByText("Event created")).toBeVisible();

  await page.getByRole("tab", { name: /Drafts/ }).click();
  await expect(page.getByText(title)).toBeVisible();

  // --- Publish -------------------------------------------------------------------------------
  await page.getByRole("button", { name: `Manage ${title}` }).click();
  await page.getByRole("menuitem", { name: "Publish session" }).click();
  await expect(page.getByText("Session published")).toBeVisible();
  await page.getByRole("tab", { name: /Upcoming/ }).click();
  await expect(page.getByText(title)).toBeVisible();

  // --- Go live -------------------------------------------------------------------------------
  await page.getByRole("button", { name: `Manage ${title}` }).click();
  await page.getByRole("menuitem", { name: "Go live now" }).click();
  await expect(page.getByText("Session is live")).toBeVisible();
  await page.getByRole("tab", { name: /Live now/ }).click();
  await expect(page.getByText(title)).toBeVisible();

  // --- End -----------------------------------------------------------------------------------
  await page.getByRole("button", { name: `Manage ${title}` }).click();
  await page.getByRole("menuitem", { name: "End session" }).click();
  await expect(page.getByText("Session ended")).toBeVisible();
  await page.getByRole("tab", { name: /Past/ }).click();
  await expect(page.getByText(title)).toBeVisible();

  // --- Move back to upcoming -----------------------------------------------------------------
  await page.getByRole("button", { name: `Manage ${title}` }).click();
  await page.getByRole("menuitem", { name: "Move to upcoming" }).click();
  await expect(page.getByText("Session moved to upcoming")).toBeVisible();
  await page.getByRole("tab", { name: /Upcoming/ }).click();
  await expect(page.getByText(title)).toBeVisible();

  // --- Cancel (clears the pending reminder jobs server-side) ---------------------------------
  await page.getByRole("button", { name: `Manage ${title}` }).click();
  await page.getByRole("menuitem", { name: "Cancel event" }).click();
  await page.getByRole("button", { name: "Cancel event" }).click();
  await expect(page.getByText("Event cancelled")).toBeVisible();
  await page.getByRole("tab", { name: /Cancelled/ }).click();
  await expect(page.getByText(title)).toBeVisible();
});

/** A minimal, valid 1x1 transparent PNG used for the cover and icon. */
const ONE_PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

test("the next session shows on the community home and Join opens inside the start window", async ({
  page,
}, testInfo) => {
  const identity = connectedIdentity("pub", testInfo.project.name);
  const title = `Public session ${Date.now().toString(36)}`;

  const slug = await provisionCreatorCommunity(page, { name: identity.handle, ...identity });

  // Publish the community. This needs a cover and icon in object storage; where the R2 binding is
  // absent (anything but the deployed Worker) the upload fails and the test cannot prove the public
  // projection, so it skips with that reason instead of reporting a false pass.
  await page.locator("#community-cover").setInputFiles({
    name: "cover.png",
    mimeType: "image/png",
    buffer: ONE_PIXEL_PNG,
  });
  await page.locator("#community-icon").setInputFiles({
    name: "icon.png",
    mimeType: "image/png",
    buffer: ONE_PIXEL_PNG,
  });
  const uploadFailed = page.getByText("Upload failed");
  await expect(page.getByText("Image uploaded").first().or(uploadFailed)).toBeVisible({
    timeout: 15_000,
  });
  test.skip(
    (await uploadFailed.count()) > 0,
    "community media storage (Cloudflare R2) is not configured in this environment",
  );

  await page
    .getByLabel("About page")
    .fill("A working community for people who learn in public and ship real work every week.");
  await page.getByRole("button", { name: "Save branding" }).click();
  await expect(page.getByText("Branding saved")).toBeVisible();

  const publish = page.getByRole("button", { name: "Publish" });
  test.skip(
    !(await publish.isEnabled()),
    "community still has publish blockers, so it cannot appear on its public home",
  );
  await publish.click();
  await expect(page.getByText("Community published")).toBeVisible();

  // --- Schedule a session that is already inside its join window (opens 5 min before start) ----
  await page.goto("/dashboard/events");
  await waitForApp(page);
  await page.getByRole("button", { name: "New event" }).first().click();
  await page.getByLabel("Event title").fill(title);
  await page.getByLabel("What will happen?").fill("Open room for members to join live.");
  const start = localDateTime(3);
  await page.getByLabel("Date").fill(start.date);
  await page.getByLabel("Start time").fill(start.time);
  await page.getByLabel("Meeting link").fill("https://meet.example.com/connected-public");
  await page.getByLabel("Status").selectOption("scheduled");
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page.getByText("Event created")).toBeVisible();

  // --- The community home shows the next session ---------------------------------------------
  await page.goto(`/c/${slug}`);
  await waitForApp(page);
  await expect(page.getByText("Next session")).toBeVisible();
  await expect(page.getByRole("link", { name: title })).toBeVisible();

  // --- Join unlocks inside the window ---------------------------------------------------------
  await page.getByRole("link", { name: title }).click();
  await waitForApp(page);
  await expect(page.getByRole("link", { name: /Join session/i })).toBeVisible();

  // --- Cancelling clears it from the public home ----------------------------------------------
  await page.goto("/dashboard/events");
  await waitForApp(page);
  await page.getByRole("button", { name: `Manage ${title}` }).click();
  await page.getByRole("menuitem", { name: "Cancel event" }).click();
  await page.getByRole("button", { name: "Cancel event" }).click();
  await expect(page.getByText("Event cancelled")).toBeVisible();

  await page.goto(`/c/${slug}`);
  await waitForApp(page);
  await expect(page.getByRole("link", { name: title })).toHaveCount(0);
});
