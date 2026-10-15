import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { clearPublicScans, expectNoA11yViolations, signIn, uniqueEmail } from "./helpers";

const FIXTURE = "http://localhost:4555";

async function submitScan(page: Page, address: string) {
  await page.goto("/scan");
  await page.getByLabel("Website address").fill(address);
  await expect(page.locator('input[name="turnstileToken"]')).not.toHaveValue("", { timeout: 20_000 });
  await page.getByRole("button", { name: "Scan site" }).click();
}

test.beforeEach(() => clearPublicScans());

test("a visitor scans a site and sees readiness scores and the top issues", async ({ page }) => {
  await page.goto("/scan");
  await expectNoA11yViolations(page, { exclude: ["[data-turnstile-widget]"] });
  await submitScan(page, FIXTURE);
  await page.waitForURL(/\/scan\/[0-9a-f-]{36}$/);
  await expect(page.getByText("SEO readiness")).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText("AEO readiness")).toBeVisible();
  await expect(page.getByText("GEO readiness")).toBeVisible();
  const issues = page.getByTestId("issue");
  await expect(issues.first()).toBeVisible();
  expect(await issues.count()).toBeLessThanOrEqual(5);
  await expect(page.getByText(/\d+ more issues?\./)).toBeVisible();
  await expectNoA11yViolations(page);

  const reportUrl = page.url();
  await signIn(page, uniqueEmail("scanner"));
  await page.goto(reportUrl);
  await expect(page.getByText(/\d+ more issues?\./)).toHaveCount(0);
  expect(await page.getByTestId("issue").count()).toBeGreaterThan(5);
});

test("a repeat scan of the same site within the hour reuses the report", async ({ page }) => {
  await submitScan(page, FIXTURE);
  await page.waitForURL(/\/scan\/[0-9a-f-]{36}$/);
  await expect(page.getByText("SEO readiness")).toBeVisible({ timeout: 45_000 });
  const first = page.url();
  await submitScan(page, FIXTURE);
  await page.waitForURL(first);
});

test("addresses that can't be scanned are refused in the form", async ({ page }) => {
  await submitScan(page, "http://127.0.0.1");
  await expect(page.getByText("Enter a website address, like example.com.")).toBeVisible();
  await expect(page.getByLabel("Website address")).toHaveValue("http://127.0.0.1");
});

test("unknown report links are not found", async ({ page }) => {
  const res = await page.goto("/scan/00000000-0000-4000-8000-000000000000");
  expect(res?.status()).toBe(404);
});
