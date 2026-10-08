import { expect, test } from "./fixtures";

test("pages carry a nonce-based CSP that changes per request", async ({ page, request }) => {
  const first = await request.get("/sign-in");
  const second = await request.get("/sign-in");
  const csp = first.headers()["content-security-policy"];
  expect(csp).toContain("script-src 'self' 'nonce-");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).not.toContain("'unsafe-eval'");
  const nonceOf = (v: string | undefined) => v?.match(/'nonce-([^']+)'/)?.[1];
  expect(nonceOf(csp)).toBeTruthy();
  expect(nonceOf(second.headers()["content-security-policy"])).not.toBe(nonceOf(csp));

  // Next's own scripts carry the nonce, so the page still hydrates and the form works.
  await page.goto("/sign-in");
  // "a@b" passes the browser's email check but fails the server's Zod check.
  await page.getByLabel("Work email").fill("a@b");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByText("Enter a valid email address.")).toBeVisible();
});
