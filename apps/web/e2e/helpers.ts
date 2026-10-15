import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { execSync } from "node:child_process";
import { resolve } from "node:path";
import { TOTP, Secret } from "otpauth";

const MAILPIT = "http://127.0.0.1:55324";
const DB = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:55322/postgres";
// Playwright runs from apps/web (package.json is not "type": "module", so no import.meta here).
const ROOT = resolve(process.cwd(), "../..");

export const uniqueEmail = (tag: string) => `${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;

export async function latestCode(email: string): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
    const { messages } = (await res.json()) as { messages: { ID: string }[] };
    if (messages?.[0]) {
      const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}`)).json()) as { Text: string };
      const match = msg.Text.match(/\b(\d{6})\b/);
      if (match) return match[1]!;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No sign-in code email for ${email}`);
}

export async function signIn(page: Page, email: string) {
  await page.goto("/sign-in");
  await completeSignIn(page, email);
}

/** Finishes sign-in on the sign-in page the browser is already on (keeps its ?next=). */
export async function completeSignIn(page: Page, email: string) {
  await page.getByLabel("Work email").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByText(`We sent a 6-digit code to ${email}.`)).toBeVisible();
  await page.getByLabel("6-digit sign-in code").fill(await latestCode(email));
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"));
}

export async function createWorkspace(page: Page, name: string) {
  await page.getByLabel("Workspace name").fill(name);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.waitForURL(/\/app$/);
}

export async function redeemProCode(page: Page) {
  await page.goto("/app/plans");
  await page.getByLabel("Access code", { exact: true }).fill(seedAccessCode());
  await page.getByRole("button", { name: "Apply code" }).click();
  await expect(page.getByText("Current plan: Pro")).toBeVisible();
}

/** Turns on an authenticator app from the Security page; the browser stays signed in at aal2. */
export async function enableTotp(page: Page) {
  await page.goto("/app/settings/security");
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await page.getByTestId("totp-secret").textContent())!.replace(/\s+/g, "");
  await page.getByLabel("Authenticator code").fill(totpCode(secret));
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByText("Two-step verification is on and verified for this session.")).toBeVisible();
}

/** `exclude`: third-party widgets we can't change (e.g. the Turnstile iframe). */
export async function expectNoA11yViolations(page: Page, opts: { exclude?: string[] } = {}) {
  let builder = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]);
  for (const selector of opts.exclude ?? []) builder = builder.exclude(selector);
  const results = await builder.analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

export function seedAccessCode(): string {
  const out = execSync("pnpm --filter @svp/db --silent e2e-seed", { cwd: ROOT, env: { ...process.env, DATABASE_URL: DB } }).toString();
  return (JSON.parse(out.trim().split("\n").pop()!) as { code: string }).code;
}

export function makeAdmin(email: string) {
  execSync(`pnpm --filter @svp/db --silent make-admin ${email}`, { cwd: ROOT, env: { ...process.env, DATABASE_URL: DB } });
}

export const totpCode = (secret: string) => new TOTP({ secret: Secret.fromBase32(secret) }).generate();

/** Forgets public scans of the local fixture site and their rate-limit counters. */
export function clearPublicScans() {
  execSync("pnpm --filter @svp/db --silent e2e-clear-scans", { cwd: ROOT, env: { ...process.env, DATABASE_URL: DB } });
}
