import { expect, test } from "./fixtures";
import { createWorkspace, enableTotp, expectNoA11yViolations, makeAdmin, signIn, totpCode, uniqueEmail } from "./helpers";

test("platform admin resets a locked-out user's two-step verification", async ({ page, browser }) => {
  const targetContext = await browser.newContext();
  const target = await targetContext.newPage();
  const targetEmail = uniqueEmail("locked");
  await signIn(target, targetEmail);
  await createWorkspace(target, "Locked Out Co");
  await enableTotp(target);

  const adminEmail = uniqueEmail("admin");
  await signIn(page, adminEmail);
  await createWorkspace(page, "Admin HQ");
  makeAdmin(adminEmail);
  await page.goto("/admin/users");
  await expect(page).toHaveURL(/\/app\/settings\/security\?next=/);
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await page.getByTestId("totp-secret").textContent())!.replace(/\s+/g, "");
  await page.getByLabel("Authenticator code").fill(totpCode(secret));
  await page.getByRole("button", { name: "Turn on" }).click();
  await page.waitForURL(/\/admin\//);
  await page.goto("/admin/users");
  await expectNoA11yViolations(page);

  await page.getByLabel("Email").fill(targetEmail);
  await page.getByRole("button", { name: "Find person" }).click();
  await expect(page.getByText("1 authenticator app")).toBeVisible();
  await page.getByRole("button", { name: `Reset two-step verification for ${targetEmail}` }).click();
  await expectNoA11yViolations(page);
  await page.getByRole("alertdialog").getByRole("button", { name: "Reset two-step verification" }).click();
  await expect(page.getByText("0 authenticator apps")).toBeVisible();

  await target.goto("/app/settings/security");
  await expect(target.getByRole("button", { name: "Set up authenticator app" })).toBeVisible();
  await targetContext.close();
});
