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

  await expect(page.getByRole("link", { name: "Get started free" }).first()).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Create the first community" }).first(),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Create the first course" })).toBeVisible();
});
