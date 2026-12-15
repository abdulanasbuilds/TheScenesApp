import { expect, test } from "@playwright/test";
import { waitForApp } from "./helpers";

test.beforeEach(() => {
  test.skip(process.env.VITE_DATA_MODE !== "supabase-staging", "hosted connected suite only");
});

test("hosted catalogue and public community metadata are real", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  await page.goto("/explore");
  await waitForApp(page);
  // The seeded communities show up in more than one section of /explore (a ranked activity list
  // and the community grid), so match the first occurrence instead of tripping Playwright's strict
  // mode. The assertion is unchanged: real catalogue data reached the page.
  await expect(page.getByRole("heading", { name: "Product Design Studio" }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "AI Builders Guild" }).first()).toBeVisible();

  await page.goto("/communities/product-design-studio");
  await waitForApp(page);
  await expect(page.getByRole("heading", { name: "Product Design Studio" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("an anonymous visitor cannot mutate community membership", async ({ page }) => {
  // The connected community page renders for anonymous visitors, but a join attempt is stopped
  // before any mutation reaches the server: the visitor is sent to sign in and no server-function
  // POST is ever issued. (Server-side denial for an authenticated-but-unauthorised caller is
  // covered by the SQL security suite; this proves the anonymous boundary end to end.)
  const mutations: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/_serverFn/") && request.method() === "POST") {
      mutations.push(request.url());
    }
  });

  await page.goto("/communities/product-design-studio");
  await waitForApp(page);
  await page.getByRole("button", { name: "Join community" }).click();

  await expect(page).toHaveURL(/\/login/);
  expect(mutations).toEqual([]);
});

test("public preview is visible while protected lesson content stays locked", async ({ page }) => {
  await page.goto(
    "/c/product-design-studio/classroom/product-design-foundations/why-product-design",
  );
  await waitForApp(page);
  await expect(page.getByRole("heading", { name: "Why Product Design" })).toBeVisible();
  await expect(page.getByText("Decisions, not decoration")).toBeVisible();

  await page.goto(
    "/c/product-design-studio/classroom/product-design-foundations/the-discovery-mindset",
  );
  await waitForApp(page);
  await expect(page.getByRole("heading", { name: "This lesson is protected" })).toBeVisible();
  await expect(page.getByText("Discovery is not a phase you finish")).toHaveCount(0);
});

test("private community child content is concealed", async ({ page }) => {
  await page.goto("/c/ai-builders-guild/classroom");
  await waitForApp(page);
  await expect(page.getByRole("heading", { name: "Community access required" })).toBeVisible();
  await expect(page.getByText("Ship AI Features with Confidence")).toHaveCount(0);
});
