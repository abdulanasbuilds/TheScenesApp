import { expect, test } from "@playwright/test";
import { waitForApp } from "./helpers";

test("search honestly reports an empty catalogue", async ({ page }) => {
  await page.goto("/search?q=agent");
  await waitForApp(page);

  await expect(page.getByRole("heading", { name: "Find a community or a course." })).toBeVisible();
  // The catalogue is genuinely empty, so the honest empty state invites the first creator.
  await expect(page.getByText("Be the first to publish")).toBeVisible();
});

test("landing page shows honest positioning instead of fabricated content", async ({ page }) => {
  await page.goto("/");
  await waitForApp(page);

  await expect(page.getByRole("heading", { name: "A home for what you teach." })).toBeVisible();
  await expect(page.getByText("Free to join · no payment setup today")).toBeVisible();
});

test("pricing path sends visitors to free signup with no plan tags", async ({ page }) => {
  await page.goto("/pricing");
  await waitForApp(page);

  // The public pricing page is intentionally retired; /pricing redirects to signup.
  await expect(page).toHaveURL(/\/register(\?.*)?$/);

  // No paid plan tags, prices or platform-fee percentages anywhere on the public surface.
  for (const forbidden of [
    "$29",
    "$99",
    "10% platform fee on sales",
    "5% platform fee on sales",
    "2% platform fee on sales",
    "Start free. Upgrade when your community grows.",
    "Monthly billing direction · yearly pricing not yet set",
  ]) {
    await expect(page.getByText(forbidden, { exact: true })).toHaveCount(0);
  }
});

test("demo login keeps its session through client navigation", async ({ page }) => {
  await page.goto("/login");
  await waitForApp(page);
  await page.getByRole("button", { name: "Log in to preview" }).click();

  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole("heading", { name: "Welcome back, Preview." })).toBeVisible();
  await expect(page.getByLabel("Open your profile")).toBeVisible();
});

test("creator event form validates and creates a local draft", async ({ page }) => {
  await page.goto("/dashboard/events");
  await waitForApp(page);
  await page.getByRole("button", { name: "New event" }).first().click();

  await page.getByLabel("Event title").fill("Review clinic");
  await page
    .getByLabel("What will happen?")
    .fill("Members bring one flow and receive a focused, structured review from the host.");
  await page.getByLabel("Status").selectOption("draft");
  await page.getByRole("button", { name: "Create event" }).click();

  await expect(page.getByRole("tab", { name: /Drafts \(1\)/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByText("Review clinic", { exact: true })).toBeVisible();
  await expect(page.getByText("Local", { exact: true })).toBeVisible();
});

test("creator dashboard starts from an honest setup state", async ({ page }) => {
  await page.goto("/dashboard/creator");
  await waitForApp(page);

  await expect(page.getByText("No community yet")).toBeVisible();
  await expect(page.getByText("Finish setting up your workspace")).toBeVisible();
});

test("marketplace stays honest without sample products", async ({ page }) => {
  await page.goto("/marketplace");
  await waitForApp(page);

  await expect(page.getByRole("heading", { name: "Buy the work, not the hype." })).toBeVisible();
  await expect(page.getByText("Nothing is listed yet")).toBeVisible();

  // An unknown listing renders an honest unavailable state; no product is fabricated for it.
  await page.goto("/marketplace/agent-blueprint-pack");
  await waitForApp(page);
  await expect(page.getByRole("heading", { name: "This listing is not available" })).toBeVisible();
  await page.getByRole("link", { name: "Back to the marketplace" }).click();
  await expect(page).toHaveURL(/\/marketplace$/);
  await expect(page.getByRole("heading", { name: "Buy the work, not the hype." })).toBeVisible();
});

test("onboarding hands a new learner to the home surface", async ({ page }) => {
  await page.goto("/onboarding");
  await waitForApp(page);

  await expect(page.getByRole("heading", { name: "What brings you here?" })).toBeVisible();
  await page.getByRole("radio", { name: /I want to learn/ }).click();

  // Choosing a goal advances to the interests step; pick one focus area.
  await expect(page.getByRole("heading", { name: "What do you want to learn?" })).toBeVisible();
  await page.getByRole("button", { name: "AI & Automation" }).click();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "How should we introduce you?" })).toBeVisible();
  await page.getByLabel("Display name").fill("Ama Boateng");
  await page.getByRole("button", { name: "Continue" }).click();

  // Optional "where you create or work" step; a learner skips it.
  await expect(
    page.getByRole("heading", { name: "Where do you create or work today?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Skip for now" }).click();

  await expect(page.getByRole("heading", { name: "Start with one useful lesson." })).toBeVisible();
  // No catalogue is invented, so no first lesson is forced; the handoff stays honest.
  await expect(page.getByText("Explore the catalogue next")).toBeVisible();
  await page.getByRole("button", { name: "Enter The Scenes" }).click();

  await expect(page).toHaveURL(/\/home$/);
});
