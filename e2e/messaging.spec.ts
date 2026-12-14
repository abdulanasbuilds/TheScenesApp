import { expect, test, type Page } from "@playwright/test";
import { waitForApp } from "./helpers";

function thread(page: Page) {
  return page.getByRole("region", { name: "Conversation" });
}

test.describe("community direct messaging", () => {
  test("opens a sample conversation and sends a sandbox message that persists", async ({
    page,
  }) => {
    await page.goto("/messages");
    await waitForApp(page);

    await expect(page.getByText("No conversations yet")).toBeVisible();
    await page.getByRole("button", { name: "Load sandbox sample" }).click();
    await expect(page.getByRole("link", { name: /Ama Mensah/ })).toBeVisible();

    // Opening the unread conversation shows the thread.
    await page.getByRole("link", { name: /Ama Mensah/ }).click();
    await expect(thread(page).getByText("@ama-mensah · Community host")).toBeVisible();

    await page.getByRole("textbox", { name: "Message" }).fill("Hello from the browser test");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(
      thread(page).getByText("Hello from the browser test", { exact: true }),
    ).toBeVisible();

    // Messages live in local storage and survive a reload.
    await page.reload();
    await waitForApp(page);
    await expect(
      thread(page).getByText("Hello from the browser test", { exact: true }),
    ).toBeVisible();
  });

  test("creates a brand-new conversation and sends the first message", async ({ page }) => {
    await page.goto("/messages");
    await waitForApp(page);

    await page.getByRole("button", { name: "New", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "New conversation" })).toBeVisible();
    await page.getByRole("textbox", { name: "Name" }).fill("E2E Contact");
    await page.getByRole("textbox", { name: "Handle" }).fill("e2e-contact");
    await page.getByRole("textbox", { name: "Role" }).fill("Member");
    await page.getByRole("button", { name: "Start conversation" }).click();

    await page.getByRole("link", { name: /E2E Contact/ }).click();
    await expect(thread(page).getByText("Say hello")).toBeVisible();
    await page.getByRole("textbox", { name: "Message" }).fill("First message");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(thread(page).getByText("First message", { exact: true })).toBeVisible();
  });

  test("stays honest: no fabricated threads and a clear sandbox label", async ({ page }) => {
    await page.goto("/messages");
    await waitForApp(page);
    await expect(page.getByText("No conversations yet")).toBeVisible();
    await expect(
      page.getByText("Sandbox messages — stored in this browser only, never delivered."),
    ).toBeVisible();
  });

  test("the real-time stream is protected and never opened by the fixture preview", async ({
    page,
    request,
  }) => {
    // The delivery endpoint exists and refuses an anonymous caller.
    const response = await request.get("/api/realtime/stream");
    expect(response.status()).toBe(401);

    // The fixture preview must not open the connected stream or log an error.
    const streamRequests: string[] = [];
    const errors: string[] = [];
    page.on("request", (req) => {
      if (req.url().includes("/api/realtime/stream")) streamRequests.push(req.url());
    });
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });

    await page.goto("/messages");
    await waitForApp(page);
    await page.goto("/notifications");
    await waitForApp(page);

    expect(streamRequests).toEqual([]);
    expect(errors).toEqual([]);
  });
});
