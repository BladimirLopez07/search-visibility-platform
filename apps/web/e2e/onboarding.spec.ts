import { expect, test } from "@playwright/test";
import { expectNoA11yViolations, seedAccessCode, signIn, uniqueEmail } from "./helpers";

test("sign in, create workspace, redeem a code", async ({ page }) => {
  await page.goto("/sign-in");
  await expectNoA11yViolations(page);

  const email = uniqueEmail("owner");
  await signIn(page, email);
  await expect(page).toHaveURL(/\/onboarding$/);
  await expectNoA11yViolations(page);

  await page.getByLabel("Workspace name").fill("E2E Agency");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByText("Plan: Free")).toBeVisible();
  await expectNoA11yViolations(page);

  await page.getByRole("link", { name: "Plans" }).click();
  await expectNoA11yViolations(page);
  await page.getByLabel("Access code", { exact: true }).fill(seedAccessCode());
  await page.getByRole("button", { name: "Apply code" }).click();
  await expect(page.getByText(/Code applied: pro plan active until/)).toBeVisible();
  await expect(page.getByText("Current plan: Pro")).toBeVisible();
});

test("signed-out users are sent to sign in", async ({ page }) => {
  await page.goto("/app");
  await expect(page).toHaveURL(/\/sign-in/);
});

test("non-admins get a 404 for the admin area", async ({ page }) => {
  await signIn(page, uniqueEmail("member"));
  const res = await page.goto("/admin/codes");
  expect(res?.status()).toBe(404);
});
