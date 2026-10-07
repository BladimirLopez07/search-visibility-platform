import { expect, test } from "@playwright/test";
import { expectNoA11yViolations, makeAdmin, signIn, totpCode, uniqueEmail } from "./helpers";

test("platform admin sets up MFA, creates and revokes a code", async ({ page }) => {
  const email = uniqueEmail("admin");
  const note = `e2e ${Date.now()}`; // unique per run: the local DB keeps rows from earlier runs
  await signIn(page, email);
  await page.getByLabel("Workspace name").fill("Admin WS");
  await page.getByRole("button", { name: "Create workspace" }).click();
  makeAdmin(email);

  await page.goto("/admin/codes");
  await expect(page).toHaveURL(/\/app\/settings\/security\?next=/);
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await page.getByTestId("totp-secret").textContent())!.trim();
  await page.getByLabel("Authenticator code").fill(totpCode(secret));
  await page.getByRole("button", { name: "Turn on" }).click();

  await expect(page).toHaveURL(/\/admin\/codes$/);
  await expectNoA11yViolations(page);
  await page.getByLabel("Note (who it's for)").fill(note);
  await page.getByRole("button", { name: "Create code" }).click();
  await expect(page.getByTestId("new-code")).toHaveText(/^SVP(-[0-9A-Z]{4}){7}$/);
  await expectNoA11yViolations(page);
  await page.getByRole("button", { name: "Done" }).click();

  const row = page.getByRole("row", { name: note });
  await expect(row.getByText("Active")).toBeVisible();
  await row.getByRole("button", { name: /Revoke/ }).click();
  await expectNoA11yViolations(page);
  await page.getByRole("alertdialog").getByRole("button", { name: "Revoke code" }).click();
  await expect(page.getByRole("row", { name: note }).getByText("Revoked")).toBeVisible();
});
