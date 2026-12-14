import { expect, test } from "@playwright/test";
import { waitForApp } from "./helpers";

const FOUNDATIONS = [
  "Describe the outcome you want to repeat",
  "Fits the time and energy you actually have",
  "A visible, reviewed checklist",
];

const PUBLISHING = [
  "Capture the result so the next one is easier",
  "Only change what the evidence supports",
  "It shows what actually shipped and when",
];

async function takeQuiz(
  page: import("@playwright/test").Page,
  quizTitle: string,
  choices: string[],
) {
  const row = page.locator("li").filter({ hasText: quizTitle });
  await row.getByRole("link", { name: /Start quiz|Retake/ }).click();
  await waitForApp(page);
  await page.getByRole("textbox", { name: /Your name/ }).fill("E2E Learner");
  for (const choice of choices) {
    await page.getByRole("radio", { name: choice, exact: true }).check();
  }
  await page.getByRole("button", { name: "Submit answers" }).click();
  await expect(page.getByText("Your score")).toBeVisible();
}

test.describe("learning assessments and certificates", () => {
  test("a learner completes a sample path, scores 100% and earns a certificate", async ({
    page,
  }) => {
    await page.goto("/assessments");
    await waitForApp(page);

    await expect(page.getByText("No quizzes yet")).toBeVisible();
    await page.getByRole("button", { name: "Load sandbox sample" }).click();
    await expect(page.getByRole("heading", { name: "Content Systems Foundations" })).toBeVisible();

    await takeQuiz(page, "Foundations check", FOUNDATIONS);
    await expect(page.getByText("3 of 3 correct · pass at 70%")).toBeVisible();

    await page.goto("/assessments");
    await waitForApp(page);
    await takeQuiz(page, "Publishing check", PUBLISHING);

    // Passing the final quiz in the path issues the certificate inline.
    await expect(page.getByText("Certificate earned")).toBeVisible();
    await expect(page.getByText(/TS-[A-Z0-9]{3}-[A-Z0-9]{4}/)).toBeVisible();
    await page.getByRole("link", { name: "View certificate" }).click();
    await waitForApp(page);

    // The certificate page names the learner and the course.
    await expect(page.getByRole("heading", { name: "E2E Learner" })).toBeVisible();
    await expect(page.getByText("Sandbox certificate — not verified by The Scenes")).toBeVisible();

    // The certificate is listed and survives a reload.
    await page.goto("/certificates");
    await waitForApp(page);
    await expect(page.getByText("Content Systems Foundations").first()).toBeVisible();
    await page.reload();
    await waitForApp(page);
    await expect(page.getByText("Content Systems Foundations").first()).toBeVisible();
  });

  test("stays honest: no fabricated quizzes before the sample is loaded", async ({ page }) => {
    await page.goto("/assessments");
    await waitForApp(page);
    await expect(page.getByText("Sandbox assessment.")).toBeVisible();
    await expect(page.getByText("No quizzes yet")).toBeVisible();

    await page.goto("/certificates");
    await waitForApp(page);
    await expect(page.getByText("No certificates yet")).toBeVisible();

    // An unknown certificate code shows a truthful not-found state, not a fake certificate.
    await page.goto("/certificates/TS-XXX-0000");
    await waitForApp(page);
    await expect(page.getByText("No certificate found for this code")).toBeVisible();
  });

  test("the creator workspace reports attempts and issued certificates", async ({ page }) => {
    await page.goto("/dashboard/assessments");
    await waitForApp(page);
    await expect(page.getByText("Sandbox assessment.")).toBeVisible();
    await expect(page.getByText("No quizzes yet")).toBeVisible();

    await page.getByRole("button", { name: "Load sandbox sample" }).click();
    await expect(page.getByRole("heading", { name: "Your quizzes" })).toBeVisible();
    await expect(page.getByText("Foundations check").first()).toBeVisible();
    await expect(page.getByText("Warm-start draft").first()).toBeVisible();
  });
});
