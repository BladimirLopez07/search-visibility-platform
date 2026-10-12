import { expect, test } from "./fixtures";
import { completeSignIn, createWorkspace, expectNoA11yViolations, redeemProCode, signIn, uniqueEmail } from "./helpers";

const rowFor = (page: import("@playwright/test").Page, email: string) => page.getByRole("row", { name: new RegExp(email.replace(/[.+]/g, "\\$&")) });

test("owner invites an editor by link; the editor joins; the owner changes the role and removes them", async ({ page, browser }) => {
  const owner = uniqueEmail("owner");
  const invitee = uniqueEmail("invitee");
  await signIn(page, owner);
  await createWorkspace(page, "Invite Agency");
  await redeemProCode(page);

  await page.getByRole("link", { name: "Members" }).click();
  await expect(page.getByText("1 of 3")).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByLabel("Email").fill(invitee);
  await page.getByLabel("Role", { exact: true }).selectOption("editor");
  await page.getByRole("button", { name: "Create invite link" }).click();
  const link = (await page.getByTestId("invite-link").textContent())!.trim();
  expect(link).toMatch(/\/invite\/[A-Za-z0-9_-]{43}$/);
  await expectNoA11yViolations(page);
  await page.getByRole("button", { name: "Done" }).click();
  await expect(rowFor(page, invitee)).toBeVisible();
  await expect(page.getByText("2 of 3")).toBeVisible();

  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await guest.goto(link);
  await expect(guest).toHaveURL(/\/sign-in\?next=/);
  await completeSignIn(guest, invitee);
  await expect(guest.getByRole("heading", { name: "Join Invite Agency" })).toBeVisible();
  await expectNoA11yViolations(guest);
  await guest.getByRole("button", { name: "Accept invite" }).click();
  await guest.waitForURL(/\/app$/);
  await expect(guest.getByText("Invite Agency").first()).toBeVisible();
  await expect(guest.getByRole("link", { name: "Members" })).toHaveCount(0);
  // Hiding the link isn't the guard: the page itself refuses editors.
  const membersRes = await guest.goto("/app/settings/members");
  expect(membersRes?.status()).toBe(404);
  await guestContext.close();

  await page.reload();
  const row = rowFor(page, invitee);
  await row.getByLabel(/Role for/).selectOption("viewer");
  await row.getByRole("button", { name: /Save role/ }).click();
  await expect(page.getByText(/Role updated/)).toBeVisible();
  await row.getByRole("button", { name: /Remove/ }).click();
  await expectNoA11yViolations(page);
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove member" }).click();
  await expect(rowFor(page, invitee)).toHaveCount(0);
});

test("an invite only works for the invited email", async ({ page, browser }) => {
  await signIn(page, uniqueEmail("owner2"));
  await createWorkspace(page, "Private Agency");
  await redeemProCode(page);
  await page.goto("/app/settings/members");
  await page.getByLabel("Email").fill(uniqueEmail("intended"));
  await page.getByRole("button", { name: "Create invite link" }).click();
  const link = (await page.getByTestId("invite-link").textContent())!.trim();

  const otherContext = await browser.newContext();
  const other = await otherContext.newPage();
  await other.goto(link);
  await completeSignIn(other, uniqueEmail("someone-else"));
  await expect(other.getByRole("heading", { name: "Wrong account" })).toBeVisible();
  await expect(other.getByText("Private Agency")).toHaveCount(0);
  await otherContext.close();
});
