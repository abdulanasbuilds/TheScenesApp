import { expect, test } from "@playwright/test";
import { waitForApp } from "./helpers";

test("a fresh production catalogue invites the first creator to publish", async ({ page }) => {
  test.skip(
    process.env.VITE_DATA_MODE !== "supabase-production",
    "fresh production database smoke test only",
  );

  await page.goto("/explore");
  await waitForApp(page);

  await expect(page.getByRole("heading", { name: "Start the first scene" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Create the first community" })).toBeVisible();
  await expect(page.getByText("Product Design Studio")).toHaveCount(0);
  await expect(page.getByText("AI Builders Guild")).toHaveCount(0);
});

test("the production homepage invites visitors to create the first community and course", async ({
  page,
}) => {
  test.skip(
    process.env.VITE_DATA_MODE !== "supabase-production",
    "fresh production database smoke test only",
  );

  await page.goto("/");
  await waitForApp(page);

  // The public homepage (`src/routes/index.tsx`) is static marketing copy: it renders the same
  // sections in every data mode and never reads the catalogue, so it carries no "first community"
  // empty-state text. Assert the real call-to-action surface instead — the hero creator CTA, the
  // closing creator CTA, and the discovery CTA — which is what "invites the first creator" means
  // on this page. (The catalogue empty state is covered by the `/explore` test above.)
  await expect(page.getByRole("link", { name: "Start a scene" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Create your scene" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Explore communities" }).first()).toBeVisible();
});
