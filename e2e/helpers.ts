import { expect, type Page } from "@playwright/test";

export async function waitForApp(page: Page) {
  await expect(page.locator("html[data-app-ready='true']")).toBeAttached();
}

/**
 * Register a real account against the connected (local Supabase) stack.
 *
 * Local confirmation is disabled, so registration signs the browser in immediately. The caller
 * decides whether to complete onboarding; skipping it keeps a test account out of every community.
 */
export async function registerConnectedUser(
  page: Page,
  input: Readonly<{ name: string; email: string; handle: string; password?: string }>,
): Promise<void> {
  await page.goto("/register");
  await waitForApp(page);
  await page.getByLabel("Full name").fill(input.name);
  await page.getByLabel("Profile handle").fill(input.handle);
  await page.getByLabel("Email address").fill(input.email);
  await page
    .getByLabel("Password", { exact: true })
    .fill(input.password ?? "connected-local-password-123");
  await page.getByLabel(/I agree/i).check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Your account and profile are saved")).toBeVisible();
}

/** A collision-free email/handle pair for one connected test account. */
export function connectedIdentity(prefix: string, projectName: string) {
  const suffix = `${projectName}${Date.now().toString(36)}`.toLowerCase().replace(/[^a-z0-9]/g, "");
  return {
    email: `${prefix}.${suffix}@test.invalid`,
    handle: `${prefix}${suffix}`.slice(0, 30),
  };
}
