import { expect, test } from "@playwright/test";
import { waitForApp } from "./helpers";

test.describe("creator commerce", () => {
  test("creates a product, coupon and affiliate, then completes a discounted checkout", async ({
    page,
  }) => {
    await page.goto("/dashboard/commerce");
    await waitForApp(page);

    // Products: create and publish.
    await page.getByRole("tab", { name: "Products" }).click();
    await expect(page.getByText("No products yet")).toBeVisible();
    await page.getByRole("textbox", { name: "Product name", exact: true }).fill("E2E Signal Pack");
    await page.getByLabel(/Price \(GH₵\)/).fill("200");
    await page
      .getByRole("textbox", { name: "Description", exact: true })
      .fill("A deterministic product created by the browser test.");
    await page.getByRole("button", { name: "Save product" }).click();
    await expect(page.getByRole("heading", { name: "E2E Signal Pack" })).toBeVisible();
    await page.getByRole("button", { name: /Publish/ }).click();
    await expect(page.getByText("Published", { exact: true })).toBeVisible();

    // Marketing: coupon and affiliate.
    await page.getByRole("tab", { name: "Coupons & affiliates" }).click();
    await page.getByRole("textbox", { name: "Code", exact: true }).fill("E2E25");
    await page.getByRole("textbox", { name: "Label", exact: true }).fill("E2E launch");
    await page.getByLabel("Percent off").fill("25");
    await page.getByRole("button", { name: "Create coupon" }).click();
    await expect(page.getByText("E2E25", { exact: true }).first()).toBeVisible();

    await page.getByRole("textbox", { name: "Partner name", exact: true }).fill("E2E Partner");
    await page
      .getByRole("textbox", { name: "Partner email", exact: true })
      .fill("partner@example.com");
    await page.getByRole("textbox", { name: "Referral code", exact: true }).fill("E2EPART");
    await page.getByRole("textbox", { name: "Commission (%)", exact: true }).fill("10");
    await page.getByRole("button", { name: "Create affiliate" }).click();
    await expect(page.getByText("E2E Partner", { exact: true })).toBeVisible();

    // Public marketplace shows the published product.
    await page.goto("/marketplace");
    await waitForApp(page);
    await expect(page.getByRole("heading", { name: "E2E Signal Pack" })).toBeVisible();

    // Checkout applies both the coupon and the affiliate commission.
    await page.goto("/marketplace/e2e-signal-pack?ref=E2EPART");
    await waitForApp(page);
    await page.getByRole("textbox", { name: "Your name", exact: true }).fill("E2E Buyer");
    await page.getByRole("textbox", { name: "Email", exact: true }).fill("buyer.e2e@example.com");
    await page.getByLabel("Coupon (optional)").fill("E2E25");
    await page.getByLabel("Referral code (optional)").fill("E2EPART");
    await expect(page.getByText("−GH₵50")).toBeVisible();
    await expect(page.getByText("GH₵150", { exact: true }).last()).toBeVisible();
    await page.getByRole("button", { name: /Complete sandbox checkout/ }).click();

    await expect(page.getByText("You are in")).toBeVisible();
    await expect(page.getByText(/TS-\d{8}-\d{4}/)).toBeVisible();
    await expect(page.getByText("Sandbox receipt")).toBeVisible();

    // The order is recorded with the correct creator net (150 - 15 fee - 15 affiliate).
    await page.goto("/dashboard/commerce");
    await waitForApp(page);
    await page.getByRole("tab", { name: "Orders & refunds" }).click();
    const row = page.getByRole("row").filter({ hasText: "E2E Signal Pack" });
    await expect(row).toContainText("E2E Buyer");
    await expect(row).toContainText("GH₵150");
    await expect(row).toContainText("GH₵120");

    // The customer is created automatically.
    await page.goto("/dashboard/analytics");
    await waitForApp(page);
    const customerRow = page.getByRole("row").filter({ hasText: "buyer.e2e@example.com" });
    await expect(customerRow).toContainText("E2E Buyer");
    await expect(customerRow).toContainText("GH₵150");

    // Data survives a reload: the ledger is persisted locally.
    await page.reload();
    await waitForApp(page);
    await expect(page.getByText("E2E Buyer").first()).toBeVisible();
  });

  test("records a refund and completes a withdrawal through every status", async ({ page }) => {
    await page.goto("/dashboard/commerce");
    await waitForApp(page);
    await page.getByRole("button", { name: "Load sandbox sample" }).click();
    await expect(page.getByText("6 live products")).toBeVisible();

    // Refund the first order.
    await page.getByRole("tab", { name: "Orders & refunds" }).click();
    const firstRow = page.getByRole("row").filter({ hasText: "TS-" }).first();
    await firstRow.getByRole("button", { name: "Refund" }).click();
    await page.getByLabel("Amount (GH₵)").fill("25");
    await page.getByRole("textbox", { name: "Reason", exact: true }).fill("Browser test refund");
    await page.getByRole("button", { name: "Record refund" }).click();
    await expect(page.getByText("Refund log")).toBeVisible();
    await expect(page.getByText("Browser test refund")).toBeVisible();

    // Set a payout account, then withdraw the available balance.
    await page.getByRole("tab", { name: "Payouts" }).click();
    await page.getByRole("textbox", { name: "Account holder", exact: true }).fill("E2E Creator");
    await page.getByRole("textbox", { name: "Destination", exact: true }).fill("024 000 0000");
    await page.getByRole("button", { name: "Save payout account" }).click();
    await expect(page.getByText(/Paying to E2E Creator/)).toBeVisible();

    await page.getByLabel("Amount (GH₵)").fill("50");
    await page.getByRole("button", { name: "Request withdrawal" }).click();
    const withdrawalRow = page
      .getByRole("row")
      .filter({ hasText: "WD-" })
      .filter({ hasText: "Mobile" });
    await expect(withdrawalRow).toContainText("Requested");
    await withdrawalRow.getByRole("button", { name: "Process" }).click();
    await expect(withdrawalRow).toContainText("Processing");
    await withdrawalRow.getByRole("button", { name: "Mark paid" }).click();
    await expect(withdrawalRow).toContainText("Paid");

    // The ledger records the payout.
    await expect(page.getByText("Transaction history")).toBeVisible();
    await expect(page.getByText(/Withdrawal WD-/).first()).toBeVisible();
  });

  test("publishes a landing page and tracks its visit", async ({ page }) => {
    await page.goto("/dashboard/commerce");
    await waitForApp(page);
    await page.getByRole("button", { name: "Load sandbox sample" }).click();

    await page.goto("/dashboard/growth");
    await waitForApp(page);
    await page.getByRole("textbox", { name: "Page name", exact: true }).fill("E2E Launch");
    await page
      .getByRole("textbox", { name: "Headline", exact: true })
      .fill("Ship the thing this week");
    await page
      .getByRole("textbox", { name: "Subheadline", exact: true })
      .fill("A landing page created by the browser test.");
    await page.getByRole("button", { name: "Create landing page" }).click();
    const pageRow = page.locator("li").filter({ hasText: "Ship the thing this week" }).first();
    await expect(pageRow).toBeVisible();
    await pageRow.getByRole("button", { name: "Publish" }).click();

    await page.goto("/l/e2e-launch");
    await waitForApp(page);
    await expect(page.getByRole("heading", { name: "Ship the thing this week" })).toBeVisible();
    await expect(page.getByText("Content Systems Toolkit").first()).toBeVisible();

    // The visit is recorded for the published page.
    await page.goto("/dashboard/growth");
    await waitForApp(page);
    const publishedRow = page.locator("li").filter({ hasText: "Ship the thing this week" }).first();
    await expect(publishedRow).toContainText(/[1-9]\d* visits/);
  });

  test("sells individual lessons and free or paid communities as products", async ({ page }) => {
    await page.goto("/dashboard/commerce");
    await waitForApp(page);
    await page.getByRole("button", { name: "Load sandbox sample" }).click();
    await expect(page.getByText("6 live products")).toBeVisible();

    await page.goto("/marketplace");
    await waitForApp(page);

    // A standalone lesson and a paid community are listed alongside courses and downloads.
    await expect(
      page.getByRole("heading", { name: "Single lesson: Repurpose one post" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Builders Circle" })).toBeVisible();

    // A zero-price community shows "Free" rather than a misleading GH₵0.
    const freeCard = page.locator("article").filter({ hasText: "Open Studio (free community)" });
    await expect(freeCard.getByText("Free", { exact: true }).first()).toBeVisible();

    // The individual lesson runs through the same validated checkout.
    await page.goto("/marketplace/single-lesson-repurpose-one-post");
    await waitForApp(page);
    await page.getByRole("textbox", { name: "Your name", exact: true }).fill("Lesson Buyer");
    await page.getByRole("textbox", { name: "Email", exact: true }).fill("lesson@example.com");
    await expect(page.getByText("GH₵35", { exact: true }).last()).toBeVisible();
    await page.getByRole("button", { name: /Complete sandbox checkout/ }).click();
    await expect(page.getByText("You are in")).toBeVisible();
    await expect(page.getByText(/TS-\d{8}-\d{4}/)).toBeVisible();

    // The lesson sale is recorded against the product.
    await page.goto("/dashboard/analytics");
    await waitForApp(page);
    const row = page.getByRole("row").filter({ hasText: "lesson@example.com" });
    await expect(row).toContainText("Lesson Buyer");
  });

  test("keeps an honest empty state before any product exists", async ({ page }) => {
    await page.goto("/marketplace");
    await waitForApp(page);
    await expect(page.getByText("Nothing is listed yet")).toBeVisible();
    await page.goto("/dashboard/commerce");
    await waitForApp(page);
    await expect(page.getByText("Sandbox ledger.")).toBeVisible();
    await expect(page.getByText("No orders yet")).toBeVisible();
  });

  test("configures channels, recovers an abandoned checkout and tests a webhook", async ({
    page,
  }) => {
    await page.goto("/dashboard/commerce");
    await waitForApp(page);
    await page.getByRole("button", { name: "Load sandbox sample" }).click();
    await expect(page.getByText("6 live products")).toBeVisible();

    // Leave a checkout halfway: blurring the email records an abandoned checkout.
    await page.goto("/marketplace/content-systems-toolkit");
    await waitForApp(page);
    await page.getByRole("textbox", { name: "Your name", exact: true }).fill("Recovery Buyer");
    await page.getByRole("textbox", { name: "Email", exact: true }).fill("recovery@example.com");
    await page.getByRole("textbox", { name: "Email", exact: true }).blur();

    await page.goto("/dashboard/growth");
    await waitForApp(page);
    await expect(page.getByText("2 waiting")).toBeVisible();

    // Email and WhatsApp channels are configured and shown as ready.
    await page
      .getByRole("textbox", { name: "Support email", exact: true })
      .fill("studio@example.com");
    await page
      .getByRole("textbox", { name: "Receipt from-address", exact: true })
      .fill("receipts@example.com");
    await page.getByRole("textbox", { name: "WhatsApp number", exact: true }).fill("024 000 0000");
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByText("Business settings saved")).toBeVisible();
    await expect(page.getByText("receipts@example.com")).toBeVisible();
    await expect(page.getByText("024 000 0000")).toBeVisible();

    // A custom domain moves through pending to verified without touching real DNS.
    await page.getByRole("textbox", { name: "Domain", exact: true }).fill("studio.example.com");
    await page.getByRole("button", { name: "Save domain" }).click();
    await expect(page.getByText("Pending DNS")).toBeVisible();
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await expect(page.getByText("Verified", { exact: true }).first()).toBeVisible();

    // Enabling the automation makes the queued recovery available to send.
    await page.getByRole("switch", { name: "Abandoned checkout recovery" }).click();
    await expect(page.getByText("Automation enabled")).toBeVisible();

    // Sending the recovery clears the queue and records the recovered amount.
    await page.getByRole("button", { name: "Send recovery now" }).click();
    await expect(page.getByText("0 waiting")).toBeVisible();
    await expect(page.getByText(/recovered 2 \(GH₵360\)/)).toBeVisible();

    // A webhook can be added and a test event recorded.
    await page
      .getByRole("textbox", { name: "Endpoint URL", exact: true })
      .fill("https://hooks.example.com/e2e");
    await page.getByRole("button", { name: "Add webhook" }).click();
    await expect(page.getByText("https://hooks.example.com/e2e")).toBeVisible();
    await page.getByRole("button", { name: "Send test" }).click();
    await expect(page.getByText("Delivered", { exact: true })).toBeVisible();
    await expect(page.getByText(/1 test deliveries/)).toBeVisible();
  });

  test("the fixture creator overview summarises sandbox activity in one place", async ({
    page,
  }) => {
    await page.goto("/dashboard/creator");
    await waitForApp(page);
    await expect(page.getByRole("heading", { name: "Sandbox business snapshot" })).toBeVisible();
    await expect(page.getByText("0 orders", { exact: false })).toBeVisible();

    await page.goto("/dashboard/commerce");
    await waitForApp(page);
    await page.getByRole("button", { name: "Load sandbox sample" }).click();
    await expect(page.getByText("6 live products")).toBeVisible();

    await page.goto("/dashboard/creator");
    await waitForApp(page);
    await expect(page.getByText("Local sandbox")).toBeVisible();
    await expect(page.getByText(/orders · [1-9]\d* customers/)).toBeVisible();
    await expect(page.getByRole("link", { name: /Open/ }).first()).toBeVisible();
  });

  test("unlocks a sandbox purchase in the library, then revokes it after a refund", async ({
    page,
  }) => {
    await page.goto("/library");
    await waitForApp(page);
    await expect(page.getByText("Nothing in your library yet")).toBeVisible();

    await page.goto("/dashboard/commerce");
    await waitForApp(page);
    await page.getByRole("button", { name: "Load sandbox sample" }).click();
    await expect(page.getByText("6 live products")).toBeVisible();

    // Buy the individual lesson through the sandbox checkout.
    await page.goto("/marketplace/single-lesson-repurpose-one-post");
    await waitForApp(page);
    await page.getByRole("textbox", { name: "Your name", exact: true }).fill("Library Learner");
    await page.getByRole("textbox", { name: "Email", exact: true }).fill("library@example.com");
    await page.getByRole("button", { name: /Complete sandbox checkout/ }).click();
    await expect(page.getByText("You are in")).toBeVisible();

    // Access is read straight from the order ledger.
    await page.goto("/library");
    await waitForApp(page);
    await expect(page.getByRole("heading", { name: "Sandbox library" })).toBeVisible();
    const card = page
      .locator("li")
      .filter({ hasText: "Single lesson: Repurpose one post" })
      .first();
    await expect(card).toContainText("Purchased");
    await card.getByRole("link", { name: /Open/ }).click();

    await expect(page.getByText("Access active")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Your access" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Course discussion/ })).toBeVisible();

    // A full refund keeps the history but revokes access.
    await page.goto("/dashboard/commerce");
    await waitForApp(page);
    await page.getByRole("tab", { name: "Orders & refunds" }).click();
    const row = page.getByRole("row").filter({ hasText: "library@example.com" });
    await row.getByRole("button", { name: "Refund" }).click();
    await page.getByLabel("Amount (GH₵)").fill("35");
    await page.getByRole("textbox", { name: "Reason", exact: true }).fill("Library revoke test");
    await page.getByRole("button", { name: "Record refund" }).click();

    await page.goto("/library");
    await waitForApp(page);
    await expect(page.getByText("Refunded").first()).toBeVisible();
    await expect(page.getByText("Access ended").first()).toBeVisible();
  });
});
