import { expect, test } from "@playwright/test";
import { connectedIdentity, registerConnectedUser, waitForApp } from "./helpers";

/**
 * Connected real-time delivery.
 *
 * These tests require a running connected stack with local confirmation disabled
 * (`VITE_DATA_MODE=supabase-local`), exactly like `auth-flow.spec.ts`. They prove the two delivery
 * promises that cannot be proven by unit tests alone:
 *
 *  1. a direct message reaches the other member's open inbox with no reload and no polling; and
 *  2. an in-app notification appears on an open notifications page the moment it is created.
 *
 * Both rely on the authenticated Server-Sent Events stream (`/api/realtime/stream`). If that stream
 * were broken or fell back to no transport, these tests would time out — which is the point.
 */
test.beforeEach(() => {
  test.skip(process.env.VITE_DATA_MODE !== "supabase-local", "connected real-time suite only");
});

test("a direct message reaches the other member's open inbox without a reload", async ({
  browser,
}, testInfo) => {
  const receiverContext = await browser.newContext();
  const senderContext = await browser.newContext();
  const receiver = await receiverContext.newPage();
  const sender = await senderContext.newPage();

  const receiverId = connectedIdentity("rtrecv", testInfo.project.name);
  const senderId = connectedIdentity("rtsend", testInfo.project.name);

  // Two distinct accounts; onboarding is skipped so neither is placed in a community.
  await registerConnectedUser(receiver, { name: "Realtime Receiver", ...receiverId });
  await registerConnectedUser(sender, { name: "Realtime Sender", ...senderId });

  // The receiver's inbox stays open and idle for the whole test: it must update by server push.
  await receiver.goto("/messages");
  await waitForApp(receiver);
  await expect(receiver.getByText("No conversations yet")).toBeVisible();

  // The sender starts a conversation with the receiver and sends one message.
  await sender.goto("/messages");
  await waitForApp(sender);
  await sender.getByRole("button", { name: "New", exact: true }).click();
  await sender.getByLabel("Find a member").fill(receiverId.handle);
  await sender.getByRole("button", { name: new RegExp(receiverId.handle) }).click();

  const body = `Instant delivery ${Date.now().toString(36)}`;
  await sender.getByRole("textbox", { name: "Message" }).fill(body);
  await sender.getByRole("button", { name: "Send" }).click();
  await expect(sender.getByText(body)).toBeVisible();

  // The receiver's untouched page shows the message with no reload and no manual navigation.
  await expect(receiver.getByText(body)).toBeVisible({ timeout: 15_000 });

  await receiverContext.close();
  await senderContext.close();
});

test("an in-app notification appears live on an open notifications page", async ({
  browser,
}, testInfo) => {
  const identity = connectedIdentity("rtnote", testInfo.project.name);
  const context = await browser.newContext();
  const idle = await context.newPage();

  await registerConnectedUser(idle, { name: "Realtime Notified", ...identity });

  // Skipping onboarding leaves the account in no community, so a join produces exactly one new
  // "You joined …" notification with no prior ambiguity.
  await idle.goto("/notifications");
  await waitForApp(idle);
  await expect(idle.getByText(/You joined Product Design Studio/)).toHaveCount(0);

  // A second page in the same signed-in session performs the action that creates the notification.
  const actor = await context.newPage();
  await actor.goto("/communities/product-design-studio");
  await waitForApp(actor);
  await actor.getByRole("button", { name: "Join community" }).click();

  // The idle page reflects it without a reload.
  await expect(idle.getByText(/You joined Product Design Studio/)).toBeVisible({
    timeout: 15_000,
  });

  await context.close();
});
