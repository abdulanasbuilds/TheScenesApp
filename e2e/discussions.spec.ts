import { expect, test } from "@playwright/test";
import { waitForApp } from "./helpers";

test.describe("course discussions", () => {
  test("a learner opens a pinned thread, replies and keeps the reply after a reload", async ({
    page,
  }) => {
    await page.goto("/discussions");
    await waitForApp(page);

    await expect(page.getByText("No discussions yet")).toBeVisible();
    await page.getByRole("button", { name: "Load sandbox sample" }).click();
    await expect(page.getByText("Sandbox discussion.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Content Systems Foundations" })).toBeVisible();
    await expect(page.getByText("Pinned").first()).toBeVisible();

    const pinnedRow = page
      .locator("li")
      .filter({ hasText: "How do you decide what to publish first?" });
    await pinnedRow.getByRole("link", { name: "Open" }).click();
    await waitForApp(page);

    await expect(page.getByText("2 replies")).toBeVisible();
    await page.getByRole("textbox", { name: "Your name" }).fill("E2E Reader");
    await page.getByRole("textbox", { name: "Reply" }).fill("Shipping the shortest piece worked.");
    await page.getByRole("button", { name: "Post reply" }).click();

    await expect(page.getByText("Shipping the shortest piece worked.")).toBeVisible();
    await expect(page.getByText("3 replies")).toBeVisible();

    // The reply is stored in the browser and survives a reload.
    await page.reload();
    await waitForApp(page);
    await expect(page.getByText("Shipping the shortest piece worked.")).toBeVisible();
    await expect(page.getByText("3 replies")).toBeVisible();
  });

  test("a learner starts a new course discussion", async ({ page }) => {
    await page.goto("/discussions");
    await waitForApp(page);

    await page.getByRole("button", { name: "Start a discussion" }).first().click();
    await page.getByRole("textbox", { name: "Course / learning path" }).fill("Design Systems");
    await page.getByRole("textbox", { name: "Your name" }).fill("E2E Author");
    await page.getByRole("textbox", { name: "Title" }).fill("Where do tokens start?");
    await page
      .getByRole("textbox", { name: "Message" })
      .fill("I am unsure whether to begin with colour or spacing.");
    await page.getByRole("button", { name: "Post discussion" }).click();

    await expect(page.getByRole("heading", { name: "Design Systems" })).toBeVisible();
    await expect(page.getByText("Where do tokens start?")).toBeVisible();
    await expect(page.getByText("1 discussion")).toBeVisible();
  });

  test("stays honest: no fabricated discussions before the sample is loaded", async ({ page }) => {
    await page.goto("/discussions");
    await waitForApp(page);
    await expect(page.getByText("Sandbox discussion.")).toBeVisible();
    await expect(page.getByText("No discussions yet")).toBeVisible();

    // An unknown post id shows a truthful not-found state, not a fake thread.
    await page.goto("/discussions/post-does-not-exist");
    await waitForApp(page);
    await expect(page.getByText("This discussion is not available")).toBeVisible();
  });

  test("the creator workspace pins and removes a discussion", async ({ page }) => {
    await page.goto("/dashboard/discussions");
    await waitForApp(page);
    await expect(page.getByText("Sandbox discussion.")).toBeVisible();
    await expect(page.getByText("No discussions yet")).toBeVisible();

    await page.getByRole("button", { name: "Load sandbox sample" }).first().click();
    await expect(page.getByRole("heading", { name: "Moderate discussions" })).toBeVisible();

    const post = page
      .locator("li")
      .filter({ hasText: "Realistic weekly cadence for a one-person studio" });
    await post.getByRole("button", { name: "Pin" }).click();
    await expect(post.getByText("Pinned")).toBeVisible();

    const deleteButton = post.getByRole("button", {
      name: "Delete Realistic weekly cadence for a one-person studio",
    });
    await deleteButton.click();
    await deleteButton.click();
    await expect(page.getByText("Realistic weekly cadence for a one-person studio")).toHaveCount(0);
  });

  test("a learner report reaches the creator queue, where it is removed or dismissed", async ({
    page,
  }) => {
    // The learner reports the pinned thread.
    await page.goto("/discussions");
    await waitForApp(page);
    await page.getByRole("button", { name: "Load sandbox sample" }).click();

    const pinnedRow = page
      .locator("li")
      .filter({ hasText: "How do you decide what to publish first?" });
    await pinnedRow.getByRole("link", { name: "Open" }).click();
    await page
      .getByRole("button", { name: "Report How do you decide what to publish first?" })
      .click();
    await page.getByLabel("Reason").selectOption("spam");
    await page.getByLabel("What is wrong? (optional)").fill("Looks like an advert.");
    await page.getByRole("button", { name: "Send report" }).click();
    await expect(page.getByText("Reported for review.")).toBeVisible();

    // The creator sees the report and removes the content.
    await page.goto("/dashboard/discussions");
    await waitForApp(page);
    await expect(page.getByRole("heading", { name: "Reported content" })).toBeVisible();
    await expect(page.getByText(/Spam or advertising/)).toBeVisible();
    await expect(page.getByText(/Looks like an advert/)).toBeVisible();
    await expect(page.getByText("1 open")).toBeVisible();
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(page.getByText("0 open")).toBeVisible();

    // The removed thread is gone for the learner.
    await page.goto("/discussions");
    await waitForApp(page);
    await expect(page.getByText("How do you decide what to publish first?")).toHaveCount(0);

    // A report that breaks no rule can be dismissed, and the content stays up.
    const cadenceRow = page
      .locator("li")
      .filter({ hasText: "Realistic weekly cadence for a one-person studio" });
    await cadenceRow.getByRole("link", { name: "Open" }).click();
    await page
      .getByRole("button", { name: "Report Realistic weekly cadence for a one-person studio" })
      .click();
    await page.getByRole("button", { name: "Send report" }).click();
    await expect(page.getByText("Reported for review.")).toBeVisible();

    await page.goto("/dashboard/discussions");
    await waitForApp(page);
    await expect(page.getByText("1 open")).toBeVisible();
    await page.getByRole("button", { name: "Dismiss" }).click();
    await expect(page.getByText("0 open")).toBeVisible();

    await page.goto("/discussions");
    await waitForApp(page);
    await expect(page.getByText("Realistic weekly cadence for a one-person studio")).toBeVisible();
  });
});
