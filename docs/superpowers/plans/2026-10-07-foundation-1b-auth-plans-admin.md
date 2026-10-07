# Foundation 1B: Sign-in, Workspace, Plans & Codes, Platform Admin — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or superpowers:subagent-driven-development) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A person can sign in with an emailed 6-digit code (Google button ready but off until OAuth credentials exist), create their workspace, see the plans, redeem a tester access code, and — as platform admin with MFA — create and revoke access codes; all on the first real UI built with the chosen stack and then given its visual identity through Impeccable.

**Architecture:** All Supabase Auth calls run on the server (server actions, route handlers, `src/proxy.ts`) through `@supabase/ssr` with **httpOnly** session cookies; there is no browser Supabase client. Every page and action re-checks the session on the server (`getSession()` uses `auth.getClaims()`, which verifies the JWT). Data reads go through `asUser()` (RLS); trusted writes go through `@svp/db` services after explicit checks. Postgres-based rate limits (ADR-0011) protect code sending, code verification, and code redemption.

**Tech Stack:** Next.js 16 (App Router, `proxy.ts`), React 19, Tailwind CSS v4, base-ui (`@base-ui/react`), class-variance-authority, clsx, Sonner, input-otp, Zod 4, `@supabase/ssr` + `@supabase/supabase-js`, Playwright + `@axe-core/playwright`, otpauth (tests only), eslint-plugin-jsx-a11y.

**Owner decisions (confirmed by the owner on 2026-10-07):**
1. **Passwordless sign-in:** email + 6-digit code, plus Google. No passwords in v1 (no password reset flow to secure, no credential stuffing). REQUIREMENTS task 1 is updated in Task 16.
2. React Hook Form is **not** installed yet: 1B forms are tiny (one or two fields); server-side Zod validation is the rule. RHF + `@hookform/resolvers` join when forms grow (Business Profile, sub-project 5).

**Not in this plan:** team members and invites + owner-role RLS fix (Plan 1C), public scan (sub-project 2), Stripe (launch), Google OAuth credentials (SETUP §9, tester stage).

**Prerequisites:** Plan 1A merged; local Supabase running (`pnpm db:start`); `.env.local` at repo root and `apps/web/.env.local` exist. Work on branch `feat/foundation-1b`. Commit messages and PR text carry **no AI attribution**.

---

## File structure (new or changed)

```
supabase/config.toml                         auth: site_url, redirects, OTP template, MFA TOTP
supabase/templates/magic_link.html           email with the 6-digit code
packages/db/src/schema/rate-limits.ts        rate_limits table (RLS on, no policies)
packages/db/src/services/rate-limit.ts       consumeRateLimit()
packages/db/src/scripts/e2e-seed.ts          seeds an admin + one access code for e2e
packages/db/test/rate-limit.test.ts
apps/web/postcss.config.mjs                  Tailwind v4
apps/web/eslint.config.mjs                   + jsx-a11y recommended rules
apps/web/next.config.ts                      + security headers
apps/web/src/app/globals.css                 Tailwind + provisional tokens (Impeccable replaces)
apps/web/src/lib/cn.ts                       clsx helper
apps/web/src/lib/safe-next.ts                validates ?next= redirects
apps/web/src/components/ui/button.tsx        cva variants
apps/web/src/components/ui/field.tsx         label + input + hint + error
apps/web/src/components/ui/code-input.tsx    input-otp, 6 digits
apps/web/src/components/ui/form-message.tsx  inline status/error text
apps/web/src/server/env.ts                   typed server env
apps/web/src/server/supabase.ts              createSupabaseServerClient(), COOKIE_OPTIONS
apps/web/src/server/session.ts               toSession(), getSession(), requireSession()
apps/web/src/server/workspace.ts             getCurrentWorkspace()
apps/web/src/server/admin.ts                 adminAccess(), requirePlatformAdmin()
apps/web/src/server/request.ts               clientIpHash()
apps/web/src/proxy.ts                        session refresh on every request
apps/web/src/app/layout.tsx                  root layout + <Toaster />
apps/web/src/app/page.tsx                    minimal landing (sign in)
apps/web/src/app/(auth)/sign-in/{page,sign-in-form,actions}.tsx|ts
apps/web/src/app/auth/callback/route.ts      OAuth code exchange
apps/web/src/app/auth/sign-out/route.ts      POST sign out
apps/web/src/app/onboarding/{page,actions}.tsx|ts
apps/web/src/app/app/layout.tsx              session + workspace guard, app shell
apps/web/src/app/app/page.tsx                home: 0-projects state
apps/web/src/app/app/plans/{page,redeem-form,actions}.tsx|ts
apps/web/src/app/app/settings/security/{page,mfa-panel,actions}.tsx|ts
apps/web/src/app/admin/layout.tsx            platform-admin + aal2 guard
apps/web/src/app/admin/codes/{page,create-code-form,actions}.tsx|ts
apps/web/test/*.test.ts                      unit tests for pure server helpers
apps/web/e2e/*.spec.ts, apps/web/playwright.config.ts
.github/workflows/ci.yml                     + e2e job
docs/adr/0014-ui-stack.md, docs/REQUIREMENTS.md, docs/ARCHITECTURE.md, docs/SETUP.md, docs/NOTES.md
```

---

### Task 1: Branch, dependencies, Tailwind, accessibility lint, security headers

**Files:** `apps/web/package.json`, `apps/web/postcss.config.mjs`, `apps/web/eslint.config.mjs`, `apps/web/next.config.ts`, `apps/web/src/app/globals.css`, `apps/web/src/app/page.tsx`, delete `apps/web/src/app/page.module.css` and `apps/web/public/{file,globe,next,vercel,window}.svg`

- [ ] **Step 1: Branch**

```bash
git checkout main && git pull && git checkout -b feat/foundation-1b
```

- [ ] **Step 2: Install**

```bash
pnpm --filter @svp/web add @base-ui/react class-variance-authority clsx sonner input-otp zod @supabase/ssr @supabase/supabase-js
pnpm --filter @svp/web add -D tailwindcss @tailwindcss/postcss eslint-plugin-jsx-a11y @playwright/test @axe-core/playwright otpauth
```

- [ ] **Step 3: Tailwind v4** — `apps/web/postcss.config.mjs`:

```js
const config = { plugins: { "@tailwindcss/postcss": {} } };
export default config;
```

Replace `apps/web/src/app/globals.css` (provisional neutral tokens; the Impeccable pass in Task 15 replaces them with the real system):

```css
@import "tailwindcss";

@theme {
  --color-ground: #f6f7f5;
  --color-surface: #ffffff;
  --color-ink: #1e2328;
  --color-muted: #5b646c;
  --color-rule: #d3d8db;
  --color-accent: #2445a8;
  --color-accent-ink: #ffffff;
  --color-pass: #2f7d4f;
  --color-warn: #a8740f;
  --color-fail: #c2362b;
}

html { color-scheme: light; }
body { background: var(--color-ground); color: var(--color-ink); }
:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
```

- [ ] **Step 4: Remove starter assets** and replace `apps/web/src/app/page.tsx`:

```bash
rm apps/web/src/app/page.module.css apps/web/public/file.svg apps/web/public/globe.svg apps/web/public/next.svg apps/web/public/vercel.svg apps/web/public/window.svg
```

```tsx
import Link from "next/link";
import { getSession } from "@/server/session";
import { redirect } from "next/navigation";

export default async function Home() {
  if (await getSession()) redirect("/app");
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-6 px-4">
      <h1 className="text-3xl font-semibold text-balance">Fix, don't just report.</h1>
      <p className="text-muted">SEO, AEO, and GEO scores for your WordPress sites, with fixes you can push in one click.</p>
      <Link href="/sign-in" className="w-fit rounded-md bg-accent px-4 py-2 font-medium text-accent-ink">Sign in</Link>
    </main>
  );
}
```

(This file compiles once Task 4 adds `@/server/session`; run checks at the end of Task 4.)

- [ ] **Step 5: Accessibility lint** — `apps/web/eslint.config.mjs`:

```js
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import jsxA11y from "eslint-plugin-jsx-a11y";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Full jsx-a11y recommended rule set (next registers the plugin; we only add rules).
  { files: ["**/*.tsx"], rules: { ...jsxA11y.flatConfigs.recommended.rules } },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "playwright-report/**", "test-results/**"]),
]);

export default eslintConfig;
```

- [ ] **Step 6: Security headers** — in `apps/web/next.config.ts`, add to `nextConfig` (keep `transpilePackages` and the `withSentryConfig` wrapper):

```ts
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          ...(process.env.NODE_ENV === "production"
            ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]
            : []),
        ],
      },
    ];
  },
```

(A full Content-Security-Policy is a pre-launch item in `docs/SECURITY.md`.)

- [ ] **Step 7: Env vars** — append to root `.env.example`:

```bash
# Supabase Auth (browser-safe values; the app still calls Auth only from the server)
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
# Show "Continue with Google" (requires Google OAuth configured in Supabase, SETUP §9)
NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=false
```

Add real local values to both `.env.local` files (from `supabase status`):

```bash
printf 'NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:55321\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=%s\nNEXT_PUBLIC_GOOGLE_AUTH_ENABLED=false\n' "$(supabase status -o env | sed -n 's/^PUBLISHABLE_KEY="\(.*\)"/\1/p')" | tee -a .env.local >> apps/web/.env.local
grep -c NEXT_PUBLIC_SUPABASE apps/web/.env.local
```
Expected: `2`.

- [ ] **Step 8: Commit** (checks run after Task 4)

```bash
git add -A && git commit -m "chore(web): UI and auth dependencies, Tailwind v4, a11y lint, security headers"
```

---

### Task 2: Local Supabase Auth settings (OTP email, MFA, URLs)

**Files:** `supabase/config.toml`, `supabase/templates/magic_link.html`

- [ ] **Step 1: Edit `supabase/config.toml`**
  - In `[auth]`: `site_url = "http://localhost:3000"` and `additional_redirect_urls = ["http://localhost:3000/auth/callback", "http://localhost:3100/auth/callback"]`.
  - In `[auth.email]`: `otp_expiry = 600` (codes valid 10 minutes).
  - Add (or uncomment and set) the magic-link template:

```toml
[auth.email.template.magic_link]
subject = "Your sign-in code"
content_path = "./supabase/templates/magic_link.html"
```

  - In `[auth.mfa.totp]`: `enroll_enabled = true` and `verify_enabled = true`.
  - In `[auth.rate_limit]`: `email_sent = 100` (local default is about 2 per hour, which would block repeated sign-ins and the e2e tests; our own rate limits still apply). Production keeps Supabase's stricter default plus a real SMTP provider.
  - Leave `[auth.external.google]` disabled (enabled at the tester stage with real credentials).

- [ ] **Step 2: Template** `supabase/templates/magic_link.html`:

```html
<h2>Your sign-in code</h2>
<p>Enter this code to sign in. It expires in 10 minutes.</p>
<p style="font-size:28px;font-weight:600;letter-spacing:6px">{{ .Token }}</p>
<p>If you didn't request this, you can ignore this email.</p>
```

- [ ] **Step 3: Restart and verify**

```bash
supabase stop && supabase start
curl -s http://127.0.0.1:55321/auth/v1/settings -H "apikey: $(supabase status -o env | sed -n 's/^PUBLISHABLE_KEY="\(.*\)"/\1/p')" | grep -o '"email":[a-z]*'
```
Expected: `"email":true`. Mailpit (local inbox) is at http://127.0.0.1:55324.

- [ ] **Step 4: Commit**

```bash
git add supabase && git commit -m "chore(supabase): local auth for email codes and TOTP MFA"
```

---

### Task 3: Postgres rate limiting

**Files:** `packages/db/src/schema/rate-limits.ts`, `packages/db/src/schema/index.ts`, `packages/db/src/services/rate-limit.ts`, `packages/db/src/index.ts`, `packages/db/test/rate-limit.test.ts`, generated migration

- [ ] **Step 1: Failing test** `packages/db/test/rate-limit.test.ts`

```ts
import { randomUUID } from "node:crypto";
import { like } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { rateLimits } from "../src/schema";
import { consumeRateLimit } from "../src/services/rate-limit";
import { close, db } from "./helpers";

const prefix = `test:${randomUUID()}`;
afterAll(async () => {
  await db.delete(rateLimits).where(like(rateLimits.key, `${prefix}%`));
  await close();
});

describe("consumeRateLimit()", () => {
  it("allows up to the limit within one window, then refuses", async () => {
    const now = new Date("2026-10-07T12:00:30Z");
    const opts = { key: `${prefix}:a`, limit: 3, windowSeconds: 60 };
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await consumeRateLimit(db, opts, now));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false]);
    expect(results.map((r) => r.remaining)).toEqual([2, 1, 0, 0]);
  });

  it("starts fresh in the next window", async () => {
    const opts = { key: `${prefix}:b`, limit: 1, windowSeconds: 60 };
    expect((await consumeRateLimit(db, opts, new Date("2026-10-07T12:00:10Z"))).allowed).toBe(true);
    expect((await consumeRateLimit(db, opts, new Date("2026-10-07T12:00:50Z"))).allowed).toBe(false);
    expect((await consumeRateLimit(db, opts, new Date("2026-10-07T12:01:05Z"))).allowed).toBe(true);
  });

  it("keeps keys independent", async () => {
    const now = new Date("2026-10-07T12:00:00Z");
    await consumeRateLimit(db, { key: `${prefix}:c`, limit: 1, windowSeconds: 60 }, now);
    expect((await consumeRateLimit(db, { key: `${prefix}:d`, limit: 1, windowSeconds: 60 }, now)).allowed).toBe(true);
  });
});
```

Run `pnpm --filter @svp/db test` → FAIL (module not found).

- [ ] **Step 2: Schema** `packages/db/src/schema/rate-limits.ts`

```ts
import { integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

/** Fixed-window counters (ADR-0011). RLS on with no policies: server-only. */
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull(),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
).enableRLS();
```

Append to `packages/db/src/schema/index.ts`: `export * from "./rate-limits";`

- [ ] **Step 3: Service** `packages/db/src/services/rate-limit.ts`

```ts
import { sql } from "drizzle-orm";
import type { DbOrTx } from "../client";
import { rateLimits } from "../schema";

export type RateLimitOptions = { key: string; limit: number; windowSeconds: number };

/** Counts one attempt for `key` in the current fixed window. Atomic (single upsert). */
export async function consumeRateLimit(
  db: DbOrTx,
  opts: RateLimitOptions,
  now: Date = new Date(),
): Promise<{ allowed: boolean; remaining: number }> {
  const windowMs = opts.windowSeconds * 1000;
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  const [row] = await db
    .insert(rateLimits)
    .values({ key: opts.key, windowStart, count: 1 })
    .onConflictDoUpdate({ target: [rateLimits.key, rateLimits.windowStart], set: { count: sql`${rateLimits.count} + 1` } })
    .returning({ count: rateLimits.count });
  const count = row?.count ?? Number.MAX_SAFE_INTEGER;
  return { allowed: count <= opts.limit, remaining: Math.max(0, opts.limit - count) };
}
```

Append to `packages/db/src/index.ts`: `export * from "./services/rate-limit";`
(Old windows are cleaned up by a worker job in sub-project 2; add that to NOTES in Task 16.)

- [ ] **Step 4: Migration, tests**

```bash
pnpm --filter @svp/db exec drizzle-kit generate --name rate_limits
grep -c "ENABLE ROW LEVEL SECURITY" packages/db/migrations/0003_rate_limits.sql   # expect 1
pnpm db:migrate && pnpm --filter @svp/db test && (cd packages/db && npx tsc --noEmit)
```
Expected: all db tests PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/db && git commit -m "feat(db): Postgres fixed-window rate limiting"
```

---

### Task 4: Server auth plumbing (Supabase client, session, proxy)

**Files:** `apps/web/src/server/env.ts`, `supabase.ts`, `session.ts`, `request.ts`, `apps/web/src/lib/safe-next.ts`, `apps/web/src/proxy.ts`; tests `apps/web/test/session.test.ts`, `apps/web/test/safe-next.test.ts`

- [ ] **Step 1: Failing tests**

`apps/web/test/session.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { toSession } from "@/server/session";

describe("toSession()", () => {
  it("maps verified claims", () => {
    expect(toSession({ sub: "u1", email: "a@b.co", aal: "aal2" })).toEqual({ userId: "u1", email: "a@b.co", aal: "aal2" });
  });
  it("defaults to aal1 and null email", () => {
    expect(toSession({ sub: "u1" })).toEqual({ userId: "u1", email: null, aal: "aal1" });
  });
  it("returns null without a subject", () => {
    expect(toSession(null)).toBeNull();
    expect(toSession({ email: "a@b.co" })).toBeNull();
  });
});
```

`apps/web/test/safe-next.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/safe-next";

describe("safeNext()", () => {
  it("keeps same-site paths", () => {
    expect(safeNext("/admin/codes")).toBe("/admin/codes");
    expect(safeNext("/app/plans?tab=1")).toBe("/app/plans?tab=1");
  });
  it("rejects anything that could leave the site", () => {
    for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "javascript:alert(1)", "", null, undefined]) {
      expect(safeNext(bad)).toBe("/app");
    }
  });
});
```

Run `pnpm --filter @svp/web test` → FAIL.

- [ ] **Step 2: Implement**

`apps/web/src/lib/safe-next.ts`:
```ts
/** Only same-site absolute paths; everything else falls back to /app (prevents open redirects). */
export function safeNext(value: string | null | undefined, fallback = "/app"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  return value;
}
```

`apps/web/src/server/env.ts`:
```ts
function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is required`);
  return value;
}

export const supabaseUrl = () => required("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL);
export const supabasePublishableKey = () =>
  required("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
export const googleAuthEnabled = () => process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true";
```

`apps/web/src/server/supabase.ts`:
```ts
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseUrl, supabasePublishableKey } from "./env";

/** Session cookies are httpOnly: only the server ever talks to Supabase Auth (SECURITY.md). */
export const COOKIE_OPTIONS: CookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
};

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  return createServerClient(supabaseUrl(), supabasePublishableKey(), {
    cookieOptions: COOKIE_OPTIONS,
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) cookieStore.set(name, value, options);
        } catch {
          // Called from a Server Component (read-only cookies); src/proxy.ts refreshes sessions.
        }
      },
    },
  });
}
```

`apps/web/src/server/session.ts`:
```ts
import { redirect } from "next/navigation";
import { cache } from "react";
import { createSupabaseServerClient } from "./supabase";

export type Session = { userId: string; email: string | null; aal: "aal1" | "aal2" };

export function toSession(claims: Record<string, unknown> | null | undefined): Session | null {
  if (!claims || typeof claims.sub !== "string") return null;
  return {
    userId: claims.sub,
    email: typeof claims.email === "string" ? claims.email : null,
    aal: claims.aal === "aal2" ? "aal2" : "aal1",
  };
}

/** Verified session for this request (getClaims verifies the JWT), or null. */
export const getSession = cache(async (): Promise<Session | null> => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  return toSession(data?.claims as Record<string, unknown> | undefined);
});

export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return session;
}
```

`apps/web/src/server/request.ts`:
```ts
import { createHash } from "node:crypto";
import { headers } from "next/headers";

/** Hash of the client IP for rate-limit keys (never store raw IPs). */
export async function clientIpHash(): Promise<string> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}
```

`apps/web/src/proxy.ts`:
```ts
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_OPTIONS } from "@/server/supabase";

/** Refreshes the Supabase session cookie on every request. Not an authorization layer. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookieOptions: COOKIE_OPTIONS,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet, headers?: Record<string, string>) => {
          for (const { name, value } of toSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
          for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value);
        },
      },
    },
  );
  await supabase.auth.getClaims();
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|monitoring|api/health).*)"],
};
```

Note: `src/server/supabase.ts` imports `next/headers`; if the proxy build complains about that import, move `COOKIE_OPTIONS` into `src/server/cookie-options.ts` and import it from both files.

- [ ] **Step 3: Verify**

```bash
pnpm --filter @svp/web test && pnpm --filter @svp/web typecheck && pnpm --filter @svp/web lint
```
Expected: PASS, no lint errors.

- [ ] **Step 4: Commit**

```bash
git add apps/web && git commit -m "feat(web): server-only Supabase auth with httpOnly cookies, session helpers, proxy refresh"
```

---

### Task 5: UI primitives and toasts

**Files:** `apps/web/src/lib/cn.ts`, `apps/web/src/components/ui/{button,field,code-input,form-message}.tsx`, `apps/web/src/app/layout.tsx`

- [ ] **Step 1: Helpers and components**

`apps/web/src/lib/cn.ts`:
```ts
import { clsx, type ClassValue } from "clsx";
export const cn = (...inputs: ClassValue[]) => clsx(inputs);
```

`apps/web/src/components/ui/button.tsx`:
```tsx
import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60",
  {
    variants: {
      intent: {
        primary: "bg-accent text-accent-ink hover:brightness-110",
        secondary: "border border-rule bg-surface text-ink hover:bg-ground",
        danger: "bg-fail text-white hover:brightness-110",
        ghost: "text-ink hover:bg-ground",
      },
      size: { sm: "h-8 px-3 text-sm", md: "h-10 px-4 text-sm", lg: "h-11 px-5 text-base" },
    },
    defaultVariants: { intent: "primary", size: "md" },
  },
);

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>;

export function Button({ className, intent, size, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={cn(buttonVariants({ intent, size }), className)} {...props} />;
}
```

`apps/web/src/components/ui/field.tsx`:
```tsx
import type { InputHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { id: string; label: string; hint?: ReactNode; error?: string };

export function Field({ id, label, hint, error, className, ...input }: FieldProps) {
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn("h-10 rounded-md border border-rule bg-surface px-3 text-sm aria-invalid:border-fail", className)}
        {...input}
      />
      {hint && <p id={`${id}-hint`} className="text-xs text-muted">{hint}</p>}
      {error && <p id={`${id}-error`} className="text-xs text-fail">{error}</p>}
    </div>
  );
}
```

`apps/web/src/components/ui/code-input.tsx`:
```tsx
"use client";
import { OTPInput, REGEXP_ONLY_DIGITS } from "input-otp";
import { cn } from "@/lib/cn";

export function CodeInput({ name, label, autoFocus }: { name: string; label: string; autoFocus?: boolean }) {
  return (
    <OTPInput
      name={name}
      maxLength={6}
      pattern={REGEXP_ONLY_DIGITS}
      autoFocus={autoFocus}
      aria-label={label}
      containerClassName="flex gap-2"
      render={({ slots }) => (
        <>
          {slots.map((slot, i) => (
            <div
              key={i}
              className={cn(
                "flex h-12 w-10 items-center justify-center rounded-md border border-rule bg-surface text-lg font-semibold tabular-nums",
                slot.isActive && "border-accent ring-2 ring-accent/30",
              )}
            >
              {slot.char ?? ""}
            </div>
          ))}
        </>
      )}
    />
  );
}
```

`apps/web/src/components/ui/form-message.tsx`:
```tsx
export function FormMessage({ tone = "error", children }: { tone?: "error" | "info"; children?: string }) {
  if (!children) return null;
  return (
    <p role={tone === "error" ? "alert" : "status"} className={tone === "error" ? "text-sm text-fail" : "text-sm text-muted"}>
      {children}
    </p>
  );
}
```

- [ ] **Step 2: Root layout with toasts** — replace `apps/web/src/app/layout.tsx`:

```tsx
import type { Metadata } from "next";
import { Toaster } from "sonner";
import "./globals.css";

export const metadata: Metadata = { title: "WP Dashboard", description: "SEO, AEO, and GEO fixes pushed to WordPress." };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">
        {children}
        <Toaster position="bottom-right" />
      </body>
    </html>
  );
}
```

- [ ] **Step 3: Verify and commit**

```bash
pnpm --filter @svp/web typecheck && pnpm --filter @svp/web lint
git add apps/web && git commit -m "feat(web): base UI primitives (button, field, code input) and toasts"
```

---

### Task 6: Sign in with an emailed code (and Google, off by default)

**Files:** `apps/web/src/app/(auth)/sign-in/{page.tsx,sign-in-form.tsx,actions.ts}`, `apps/web/src/app/auth/callback/route.ts`, `apps/web/src/app/auth/sign-out/route.ts`

- [ ] **Step 1: Actions** `apps/web/src/app/(auth)/sign-in/actions.ts`

```ts
"use server";
import { consumeRateLimit } from "@svp/db";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/server/db";
import { googleAuthEnabled } from "@/server/env";
import { clientIpHash } from "@/server/request";
import { createSupabaseServerClient } from "@/server/supabase";
import { safeNext } from "@/lib/safe-next";
import { headers } from "next/headers";

export type SignInState = { step: "email" | "code"; email?: string; error?: string; info?: string };

const emailSchema = z.email().max(254);
const codeSchema = z.string().regex(/^\d{6}$/);
const FIFTEEN_MIN = 900;

export async function sendCode(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = emailSchema.safeParse(String(formData.get("email") ?? "").trim().toLowerCase());
  if (!parsed.success) return { step: "email", error: "Enter a valid email address." };
  const email = parsed.data;

  const db = getDb();
  const ip = await clientIpHash();
  const [byEmail, byIp] = await Promise.all([
    consumeRateLimit(db, { key: `otp-send:email:${email}`, limit: 5, windowSeconds: FIFTEEN_MIN }),
    consumeRateLimit(db, { key: `otp-send:ip:${ip}`, limit: 20, windowSeconds: FIFTEEN_MIN }),
  ]);
  if (!byEmail.allowed || !byIp.allowed) return { step: "email", email, error: "Too many attempts. Try again in 15 minutes." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  if (error) return { step: "email", email, error: "We couldn't send the code. Try again in a minute." };
  return { step: "code", email, info: `We sent a 6-digit code to ${email}.` };
}

export async function verifyCode(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const email = emailSchema.safeParse(String(formData.get("email") ?? "").trim().toLowerCase());
  const token = codeSchema.safeParse(String(formData.get("token") ?? ""));
  if (!email.success) return { step: "email", error: "Enter your email again." };
  if (!token.success) return { step: "code", email: email.data, error: "Enter the 6-digit code." };

  const limit = await consumeRateLimit(getDb(), { key: `otp-verify:email:${email.data}`, limit: 10, windowSeconds: FIFTEEN_MIN });
  if (!limit.allowed) return { step: "code", email: email.data, error: "Too many attempts. Request a new code in 15 minutes." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({ email: email.data, token: token.data, type: "email" });
  if (error) return { step: "code", email: email.data, error: "That code is incorrect or has expired." };
  redirect(safeNext(String(formData.get("next") ?? "")));
}

export async function signInWithGoogle(formData: FormData): Promise<void> {
  if (!googleAuthEnabled()) redirect("/sign-in");
  const origin = (await headers()).get("origin") ?? "http://localhost:3000";
  const next = safeNext(String(formData.get("next") ?? ""));
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  if (error || !data.url) redirect("/sign-in?error=google");
  redirect(data.url);
}
```

- [ ] **Step 2: Form** `apps/web/src/app/(auth)/sign-in/sign-in-form.tsx`

```tsx
"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { CodeInput } from "@/components/ui/code-input";
import { Field } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { sendCode, signInWithGoogle, verifyCode, type SignInState } from "./actions";

export function SignInForm({ next, googleEnabled }: { next: string; googleEnabled: boolean }) {
  const [sendState, sendAction, sending] = useActionState<SignInState, FormData>(sendCode, { step: "email" });
  const [verifyState, verifyAction, verifying] = useActionState<SignInState, FormData>(verifyCode, { step: "code" });
  const email = verifyState.email ?? sendState.email;
  const onCodeStep = sendState.step === "code" && verifyState.step !== "email";

  if (onCodeStep && email) {
    return (
      <div className="flex flex-col gap-4">
        <FormMessage tone="info">{sendState.info}</FormMessage>
        <form action={verifyAction} className="flex flex-col gap-4">
          <input type="hidden" name="email" value={email} />
          <input type="hidden" name="next" value={next} />
          <CodeInput name="token" label="6-digit sign-in code" autoFocus />
          <FormMessage>{verifyState.error}</FormMessage>
          <Button type="submit" disabled={verifying}>{verifying ? "Checking…" : "Sign in"}</Button>
        </form>
        <form action={sendAction}>
          <input type="hidden" name="email" value={email} />
          <Button type="submit" intent="ghost" size="sm" disabled={sending}>Send a new code</Button>
        </form>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <form action={sendAction} className="flex flex-col gap-4">
        <Field id="email" name="email" type="email" label="Work email" autoComplete="email" required defaultValue={email} error={sendState.error} />
        <Button type="submit" disabled={sending}>{sending ? "Sending…" : "Email me a code"}</Button>
      </form>
      {googleEnabled && (
        <form action={signInWithGoogle}>
          <input type="hidden" name="next" value={next} />
          <Button type="submit" intent="secondary" className="w-full">Continue with Google</Button>
        </form>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Page** `apps/web/src/app/(auth)/sign-in/page.tsx`

```tsx
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/safe-next";
import { googleAuthEnabled } from "@/server/env";
import { getSession } from "@/server/session";
import { SignInForm } from "./sign-in-form";

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const params = await searchParams;
  const next = safeNext(typeof params.next === "string" ? params.next : undefined);
  if (await getSession()) redirect(next);
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-4">
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <p className="text-sm text-muted">New here? Signing in creates your account.</p>
      <SignInForm next={next} googleEnabled={googleAuthEnabled()} />
    </main>
  );
}
```

- [ ] **Step 4: OAuth callback** `apps/web/src/app/auth/callback/route.ts`

```ts
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/safe-next";
import { createSupabaseServerClient } from "@/server/supabase";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safeNext(url.searchParams.get("next"));
  if (code) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }
  return NextResponse.redirect(new URL("/sign-in?error=oauth", url.origin));
}
```

- [ ] **Step 5: Sign out** `apps/web/src/app/auth/sign-out/route.ts` (POST only, so a link or image can't sign people out)

```ts
import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/server/supabase";

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL("/sign-in", request.url), { status: 303 });
}
```

- [ ] **Step 6: Manual check**

```bash
pnpm --filter @svp/web dev
```
Open http://localhost:3000/sign-in, enter `you@example.test`, open Mailpit (http://127.0.0.1:55324), copy the code, enter it. Expected: redirect to `/app` (404 until Task 7). In DevTools → Application → Cookies, the `sb-…-auth-token` cookie shows **HttpOnly ✓**.

- [ ] **Step 7: Verify and commit**

```bash
pnpm --filter @svp/web typecheck && pnpm --filter @svp/web lint && pnpm --filter @svp/web test
git add apps/web && git commit -m "feat(web): passwordless sign-in with emailed code, Google-ready, sign out"
```

---

### Task 7: App shell, workspace guard, onboarding, home

**Files:** `apps/web/src/server/workspace.ts`, `apps/web/src/app/onboarding/{page.tsx,actions.ts}`, `apps/web/src/app/app/{layout.tsx,page.tsx}`

- [ ] **Step 1: Current workspace** `apps/web/src/server/workspace.ts`

```ts
import { asUser, schema } from "@svp/db";
import { asc, eq } from "drizzle-orm";
import { cache } from "react";
import { getDb } from "./db";
import type { Session } from "./session";

export type CurrentWorkspace = { id: string; name: string; role: "owner" | "admin" | "editor" | "viewer" };

/** The user's first workspace (switcher comes later). Read through RLS. */
export const getCurrentWorkspace = cache(async (session: Session): Promise<CurrentWorkspace | null> => {
  const rows = await asUser(getDb(), { sub: session.userId }, (tx) =>
    tx
      .select({ id: schema.workspaces.id, name: schema.workspaces.name, role: schema.workspaceMembers.role })
      .from(schema.workspaceMembers)
      .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.workspaceMembers.workspaceId))
      .where(eq(schema.workspaceMembers.userId, session.userId))
      .orderBy(asc(schema.workspaceMembers.createdAt))
      .limit(1),
  );
  return rows[0] ?? null;
});
```

- [ ] **Step 2: Onboarding** `apps/web/src/app/onboarding/actions.ts`

```ts
"use server";
import { DomainError } from "@svp/core";
import { createWorkspace } from "@svp/db";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/server/db";
import { requireSession } from "@/server/session";
import { getCurrentWorkspace } from "@/server/workspace";

export type OnboardingState = { error?: string };
const nameSchema = z.string().trim().min(1, "Enter a name.").max(80, "Use 80 characters or fewer.");

export async function createWorkspaceAction(_prev: OnboardingState, formData: FormData): Promise<OnboardingState> {
  const session = await requireSession();
  if (await getCurrentWorkspace(session)) redirect("/app");
  const parsed = nameSchema.safeParse(formData.get("name"));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Enter a name." };
  try {
    await createWorkspace(getDb(), { userId: session.userId, name: parsed.data });
  } catch (e) {
    if (e instanceof DomainError) return { error: e.message };
    throw e;
  }
  redirect("/app");
}
```

`apps/web/src/app/onboarding/page.tsx`:
```tsx
import { redirect } from "next/navigation";
import { requireSession } from "@/server/session";
import { getCurrentWorkspace } from "@/server/workspace";
import { OnboardingForm } from "./onboarding-form";

export default async function OnboardingPage() {
  const session = await requireSession();
  if (await getCurrentWorkspace(session)) redirect("/app");
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-4">
      <h1 className="text-2xl font-semibold">Name your workspace</h1>
      <p className="text-sm text-muted">Usually your agency or company name. You can change it later.</p>
      <OnboardingForm />
    </main>
  );
}
```

`apps/web/src/app/onboarding/onboarding-form.tsx`:
```tsx
"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { createWorkspaceAction, type OnboardingState } from "./actions";

export function OnboardingForm() {
  const [state, action, pending] = useActionState<OnboardingState, FormData>(createWorkspaceAction, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field id="name" name="name" label="Workspace name" required maxLength={80} autoComplete="organization" error={state.error} />
      <Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create workspace"}</Button>
    </form>
  );
}
```

- [ ] **Step 3: App layout guard and shell** `apps/web/src/app/app/layout.tsx`

```tsx
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireSession } from "@/server/session";
import { getCurrentWorkspace } from "@/server/workspace";

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const session = await requireSession();
  const workspace = await getCurrentWorkspace(session);
  if (!workspace) redirect("/onboarding");
  return (
    <div className="min-h-dvh">
      <header className="flex items-center justify-between border-b border-rule bg-surface px-4 py-3">
        <div className="flex items-center gap-4">
          <span className="font-semibold">{workspace.name}</span>
          <nav aria-label="Main" className="flex gap-3 text-sm">
            <Link href="/app">Projects</Link>
            <Link href="/app/plans">Plans</Link>
            <Link href="/app/settings/security">Security</Link>
          </nav>
        </div>
        <form action="/auth/sign-out" method="post">
          <button type="submit" className="text-sm text-muted hover:text-ink">Sign out</button>
        </form>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
    </div>
  );
}
```

- [ ] **Step 4: Home (0 projects)** `apps/web/src/app/app/page.tsx` — per `docs/design/briefs/projects-home.md` §4 "0 projects":

```tsx
import { getWorkspacePlan } from "@svp/db";
import Link from "next/link";
import { getDb } from "@/server/db";
import { requireSession } from "@/server/session";
import { getCurrentWorkspace } from "@/server/workspace";

export default async function AppHome() {
  const session = await requireSession();
  const workspace = (await getCurrentWorkspace(session))!;
  const plan = await getWorkspacePlan(getDb(), workspace.id);
  return (
    <section className="flex flex-col gap-6">
      <p className="text-sm text-muted">
        Plan: <span className="font-medium text-ink">{plan.name}</span> · <Link href="/app/plans" className="underline">Change</Link>
      </p>
      <div className="flex flex-col gap-3 rounded-lg border border-rule bg-surface p-6">
        <h1 className="text-2xl font-semibold">Scan your site</h1>
        <p className="text-sm text-muted">Get SEO, AEO, and GEO scores in about 30 seconds. No plugin needed.</p>
        <div className="flex gap-2">
          <label htmlFor="scan-url" className="sr-only">Website address</label>
          <input id="scan-url" disabled placeholder="https://yoursite.com" className="h-10 flex-1 rounded-md border border-rule bg-ground px-3 text-sm" />
          <button type="button" disabled className="h-10 rounded-md bg-accent px-4 text-sm font-medium text-accent-ink opacity-60">Scan</button>
        </div>
        <p className="text-xs text-muted">Scanning arrives in the next release.</p>
      </div>
    </section>
  );
}
```

- [ ] **Step 5: Manual check and commit**

Sign in as a new email → lands on `/onboarding` → create "Test Agency" → `/app` shows "Plan: Free" and the scan card. Visiting `/app` signed out → redirected to `/sign-in`.

```bash
pnpm --filter @svp/web typecheck && pnpm --filter @svp/web lint
git add apps/web && git commit -m "feat(web): workspace onboarding, app shell with session and workspace guards, home"
```

---

### Task 8: Plans page and access-code redemption

**Files:** `apps/web/src/app/app/plans/{page.tsx,redeem-form.tsx,actions.ts,messages.ts}`, test `apps/web/test/redeem-messages.test.ts`

- [ ] **Step 1: Failing test** `apps/web/test/redeem-messages.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { redeemErrorMessage } from "@/app/app/plans/messages";

describe("redeemErrorMessage()", () => {
  it("maps every service error code to plain language", () => {
    for (const code of ["invalid_code", "code_revoked", "code_expired", "code_used_up", "already_redeemed", "forbidden"]) {
      const msg = redeemErrorMessage(code);
      expect(msg).not.toMatch(/_/);
      expect(msg.length).toBeGreaterThan(10);
    }
  });
  it("falls back for unknown codes", () => {
    expect(redeemErrorMessage("weird")).toBe("Something went wrong. Try again.");
  });
});
```

- [ ] **Step 2: Messages** `apps/web/src/app/app/plans/messages.ts`

```ts
const MESSAGES: Record<string, string> = {
  invalid_code: "That code isn't valid. Check it and try again.",
  code_revoked: "This code has been revoked.",
  code_expired: "This code has expired.",
  code_used_up: "This code has reached its redemption limit.",
  already_redeemed: "This workspace has already used this code.",
  forbidden: "Only the workspace owner can redeem codes.",
};
export const redeemErrorMessage = (code: string) => MESSAGES[code] ?? "Something went wrong. Try again.";
```

- [ ] **Step 3: Action** `apps/web/src/app/app/plans/actions.ts`

```ts
"use server";
import { DomainError } from "@svp/core";
import { consumeRateLimit, redeemAccessCode } from "@svp/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/server/db";
import { requireSession } from "@/server/session";
import { getCurrentWorkspace } from "@/server/workspace";
import { redeemErrorMessage } from "./messages";

export type RedeemState = { status: "idle" | "ok" | "error"; message?: string };
const codeSchema = z.string().trim().min(8).max(64);

export async function redeemCodeAction(_prev: RedeemState, formData: FormData): Promise<RedeemState> {
  const session = await requireSession();
  const workspace = await getCurrentWorkspace(session);
  if (!workspace) return { status: "error", message: "Create a workspace first." };
  const parsed = codeSchema.safeParse(formData.get("code"));
  if (!parsed.success) return { status: "error", message: redeemErrorMessage("invalid_code") };

  const limit = await consumeRateLimit(getDb(), { key: `redeem:user:${session.userId}`, limit: 10, windowSeconds: 3600 });
  if (!limit.allowed) return { status: "error", message: "Too many attempts. Try again in an hour." };

  try {
    const res = await redeemAccessCode(getDb(), { userId: session.userId, workspaceId: workspace.id, code: parsed.data });
    revalidatePath("/app", "layout");
    return { status: "ok", message: `Code applied: ${res.planId} plan active until ${res.endsAt.toLocaleDateString("en-US", { dateStyle: "medium" })}.` };
  } catch (e) {
    if (e instanceof DomainError) return { status: "error", message: redeemErrorMessage(e.code) };
    throw e;
  }
}
```

- [ ] **Step 4: Form** `apps/web/src/app/app/plans/redeem-form.tsx`

```tsx
"use client";
import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { redeemCodeAction, type RedeemState } from "./actions";

export function RedeemForm() {
  const [state, action, pending] = useActionState<RedeemState, FormData>(redeemCodeAction, { status: "idle" });
  useEffect(() => {
    if (state.status === "ok" && state.message) toast.success(state.message);
  }, [state]);
  return (
    <form action={action} className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <div className="flex-1">
        <Field id="code" name="code" label="Access code" placeholder="SVP-XXXX-XXXX-…" autoComplete="off" spellCheck={false} required error={state.status === "error" ? state.message : undefined} />
      </div>
      <Button type="submit" disabled={pending}>{pending ? "Applying…" : "Apply code"}</Button>
    </form>
  );
}
```

- [ ] **Step 5: Page** `apps/web/src/app/app/plans/page.tsx`

```tsx
import { asUser, getWorkspacePlan, schema } from "@svp/db";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { requireSession } from "@/server/session";
import { getCurrentWorkspace } from "@/server/workspace";
import { RedeemForm } from "./redeem-form";

export default async function PlansPage() {
  const session = await requireSession();
  const workspace = (await getCurrentWorkspace(session))!;
  const [plans, current] = await Promise.all([
    asUser(getDb(), { sub: session.userId }, (tx) =>
      tx.select().from(schema.plans).where(eq(schema.plans.isPublic, true)).orderBy(asc(schema.plans.rank)),
    ),
    getWorkspacePlan(getDb(), workspace.id),
  ]);
  return (
    <section className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Plans</h1>
        <p className="text-sm text-muted">Current plan: <span className="font-medium text-ink">{current.name}</span></p>
      </header>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {plans.map((p) => (
          <li key={p.id} className="flex flex-col gap-2 rounded-lg border border-rule bg-surface p-4" aria-current={p.id === current.id ? "true" : undefined}>
            <h2 className="font-semibold">{p.name}</h2>
            <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm tabular-nums">
              <dt className="text-muted">Projects</dt><dd>{p.limits.projects}</dd>
              <dt className="text-muted">Pages per scan</dt><dd>{p.limits.pagesPerScan.toLocaleString("en-US")}</dd>
              <dt className="text-muted">AI credits / month</dt><dd>{p.limits.aiCreditsPerMonth.toLocaleString("en-US")}</dd>
              <dt className="text-muted">Push and rollback</dt><dd>{p.features.push ? "Yes" : "No"}</dd>
            </dl>
            {p.id === current.id && <p className="text-xs font-medium text-pass">Your plan</p>}
          </li>
        ))}
      </ul>
      <section aria-labelledby="redeem-heading" className="flex flex-col gap-3 rounded-lg border border-rule bg-surface p-6">
        <h2 id="redeem-heading" className="font-semibold">Have an access code?</h2>
        <RedeemForm />
      </section>
    </section>
  );
}
```

- [ ] **Step 6: Verify and commit**

```bash
pnpm --filter @svp/web test && pnpm --filter @svp/web typecheck && pnpm --filter @svp/web lint
git add apps/web && git commit -m "feat(web): plans page and access-code redemption with rate limiting"
```

---

### Task 9: MFA (authenticator app) for any user

**Files:** `apps/web/src/app/app/settings/security/{page.tsx,mfa-panel.tsx,actions.ts}`

- [ ] **Step 1: Actions** `apps/web/src/app/app/settings/security/actions.ts`

```ts
"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { safeNext } from "@/lib/safe-next";
import { requireSession } from "@/server/session";
import { createSupabaseServerClient } from "@/server/supabase";

export type EnrollState = { status: "idle" | "enrolling" | "error"; factorId?: string; qrCode?: string; secret?: string; message?: string };
const codeSchema = z.string().regex(/^\d{6}$/);

export async function startEnrollment(): Promise<EnrollState> {
  await requireSession();
  const supabase = await createSupabaseServerClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  for (const f of factors?.all ?? []) {
    if (f.factor_type === "totp" && f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Authenticator app" });
  if (error || !data) return { status: "error", message: "Couldn't start setup. Try again." };
  return { status: "enrolling", factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

export async function confirmFactor(_prev: EnrollState, formData: FormData): Promise<EnrollState> {
  await requireSession();
  const factorId = z.uuid().safeParse(formData.get("factorId"));
  const code = codeSchema.safeParse(formData.get("code"));
  if (!factorId.success) return { status: "error", message: "Start setup again." };
  if (!code.success) return { ..._prev, message: "Enter the 6-digit code from your app." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factorId.data, code: code.data });
  if (error) return { ..._prev, message: "That code didn't match. Check your app's time and try again." };
  redirect(safeNext(String(formData.get("next") ?? ""), "/app/settings/security"));
}

/** For users who already have a verified factor and need aal2 (e.g. platform admins). */
export async function verifyFactor(_prev: { message?: string }, formData: FormData): Promise<{ message?: string }> {
  await requireSession();
  const code = codeSchema.safeParse(formData.get("code"));
  if (!code.success) return { message: "Enter the 6-digit code from your app." };
  const supabase = await createSupabaseServerClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const factor = factors?.totp?.[0];
  if (!factor) return { message: "Set up an authenticator app first." };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.data });
  if (error) return { message: "That code didn't match. Try again." };
  redirect(safeNext(String(formData.get("next") ?? "")));
}
```

- [ ] **Step 2: Panel** `apps/web/src/app/app/settings/security/mfa-panel.tsx`

```tsx
"use client";
import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { CodeInput } from "@/components/ui/code-input";
import { FormMessage } from "@/components/ui/form-message";
import { confirmFactor, startEnrollment, verifyFactor, type EnrollState } from "./actions";

export function MfaPanel({ hasFactor, aal, next }: { hasFactor: boolean; aal: "aal1" | "aal2"; next: string }) {
  const [enroll, setEnroll] = useState<EnrollState>({ status: "idle" });
  const [starting, startTransition] = useTransition();

  if (hasFactor && aal === "aal2") return <p className="text-sm">Two-step verification is on and verified for this session.</p>;
  if (hasFactor) return <VerifyForm next={next} />;
  if (enroll.status === "enrolling") return <ConfirmForm key={enroll.factorId} enroll={enroll} next={next} />;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">Protect your account with an authenticator app (Google Authenticator, 1Password, Authy).</p>
      <FormMessage>{enroll.message}</FormMessage>
      <Button className="w-fit" disabled={starting} onClick={() => startTransition(async () => setEnroll(await startEnrollment()))}>
        Set up authenticator app
      </Button>
    </div>
  );
}

function ConfirmForm({ enroll, next }: { enroll: EnrollState; next: string }) {
  const [state, action, pending] = useActionState(confirmFactor, enroll);
  return (
    <form action={action} className="flex flex-col gap-4">
      <p className="text-sm">Scan this QR code with your authenticator app, then enter the 6-digit code it shows.</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- data URL from Supabase, not an optimizable asset */}
      <img src={enroll.qrCode} alt="QR code for your authenticator app" width={180} height={180} className="rounded-md border border-rule bg-white p-2" />
      <p className="text-xs text-muted">Can't scan? Enter this key: <code data-testid="totp-secret" className="font-mono">{enroll.secret}</code></p>
      <input type="hidden" name="factorId" value={enroll.factorId} />
      <input type="hidden" name="next" value={next} />
      <CodeInput name="code" label="Authenticator code" />
      <FormMessage>{state.message}</FormMessage>
      <Button type="submit" disabled={pending} className="w-fit">Turn on</Button>
    </form>
  );
}

function VerifyForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(verifyFactor, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <p className="text-sm">Enter the code from your authenticator app to continue.</p>
      <input type="hidden" name="next" value={next} />
      <CodeInput name="code" label="Authenticator code" autoFocus />
      <FormMessage>{state.message}</FormMessage>
      <Button type="submit" disabled={pending} className="w-fit">Verify</Button>
    </form>
  );
}
```

- [ ] **Step 3: Page** `apps/web/src/app/app/settings/security/page.tsx`

```tsx
import { safeNext } from "@/lib/safe-next";
import { requireSession } from "@/server/session";
import { createSupabaseServerClient } from "@/server/supabase";
import { MfaPanel } from "./mfa-panel";

export default async function SecurityPage({ searchParams }: PageProps<"/app/settings/security">) {
  const session = await requireSession();
  const params = await searchParams;
  const next = safeNext(typeof params.next === "string" ? params.next : undefined, "/app/settings/security");
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.mfa.listFactors();
  const hasFactor = (data?.totp?.length ?? 0) > 0;
  return (
    <section className="flex max-w-lg flex-col gap-4">
      <h1 className="text-2xl font-semibold">Security</h1>
      <div className="rounded-lg border border-rule bg-surface p-6">
        <h2 className="mb-3 font-semibold">Two-step verification</h2>
        <MfaPanel hasFactor={hasFactor} aal={session.aal} next={next} />
      </div>
    </section>
  );
}
```

- [ ] **Step 4: Manual check and commit**

Signed in at `/app/settings/security` → Set up → scan QR (or type the key) in an authenticator app → enter code → page shows "on and verified".

```bash
pnpm --filter @svp/web typecheck && pnpm --filter @svp/web lint
git add apps/web && git commit -m "feat(web): authenticator-app MFA enrollment and verification"
```

---

### Task 10: Platform admin guard

**Files:** `apps/web/src/server/admin.ts`, `apps/web/src/app/admin/layout.tsx`, test `apps/web/test/admin-access.test.ts`

- [ ] **Step 1: Failing test** `apps/web/test/admin-access.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { adminAccess } from "@/server/admin";

const s = (aal: "aal1" | "aal2") => ({ userId: "u", email: null, aal });

describe("adminAccess()", () => {
  it("hides the admin area from non-admins, whatever their MFA level", () => {
    expect(adminAccess(s("aal1"), false)).toBe("not_found");
    expect(adminAccess(s("aal2"), false)).toBe("not_found");
    expect(adminAccess(null, false)).toBe("sign_in");
  });
  it("requires MFA for admins", () => {
    expect(adminAccess(s("aal1"), true)).toBe("needs_mfa");
    expect(adminAccess(s("aal2"), true)).toBe("ok");
  });
});
```

- [ ] **Step 2: Implement** `apps/web/src/server/admin.ts`

```ts
import { isPlatformAdmin } from "@svp/db";
import { notFound, redirect } from "next/navigation";
import { getDb } from "./db";
import { getSession, type Session } from "./session";

export type AdminAccess = "ok" | "sign_in" | "not_found" | "needs_mfa";

export function adminAccess(session: Session | null, isAdmin: boolean): AdminAccess {
  if (!session) return "sign_in";
  if (!isAdmin) return "not_found";
  return session.aal === "aal2" ? "ok" : "needs_mfa";
}

/** Use in every admin page AND every admin server action. */
export async function requirePlatformAdmin(next = "/admin/codes"): Promise<Session> {
  const session = await getSession();
  const access = adminAccess(session, session ? await isPlatformAdmin(getDb(), session.userId) : false);
  if (access === "sign_in") redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  if (access === "not_found") notFound();
  if (access === "needs_mfa") redirect(`/app/settings/security?next=${encodeURIComponent(next)}`);
  return session!;
}
```

`apps/web/src/app/admin/layout.tsx`:
```tsx
import Link from "next/link";
import { requirePlatformAdmin } from "@/server/admin";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  await requirePlatformAdmin();
  return (
    <div className="min-h-dvh">
      <header className="flex items-center gap-4 border-b border-rule bg-surface px-4 py-3">
        <span className="font-semibold">Platform admin</span>
        <nav aria-label="Admin" className="text-sm"><Link href="/admin/codes">Access codes</Link></nav>
        <Link href="/app" className="ml-auto text-sm text-muted">Back to app</Link>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
    </div>
  );
}
```

- [ ] **Step 3: Verify and commit**

```bash
pnpm --filter @svp/web test && pnpm --filter @svp/web typecheck
git add apps/web && git commit -m "feat(web): platform admin guard requiring MFA (404 for non-admins)"
```

---

### Task 11: Admin access codes page (create once-visible, list, revoke)

**Files:** `apps/web/src/app/admin/codes/{page.tsx,create-code-form.tsx,actions.ts}`

- [ ] **Step 1: Actions** `apps/web/src/app/admin/codes/actions.ts`

```ts
"use server";
import { DomainError } from "@svp/core";
import { createAccessCode, revokeAccessCode } from "@svp/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePlatformAdmin } from "@/server/admin";
import { getDb } from "@/server/db";

export type CreateCodeState = { status: "idle" | "created" | "error"; code?: string; message?: string };

const createSchema = z.object({
  planId: z.enum(["starter", "pro", "agency"]),
  durationDays: z.coerce.number().int().min(1).max(3650),
  maxRedemptions: z.coerce.number().int().min(1).max(10_000),
  expiresOn: z.union([z.literal(""), z.iso.date()]),
  note: z.string().trim().max(200),
});

export async function createCodeAction(_prev: CreateCodeState, formData: FormData): Promise<CreateCodeState> {
  const admin = await requirePlatformAdmin();
  const parsed = createSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Check the fields and try again." };
  const { planId, durationDays, maxRedemptions, expiresOn, note } = parsed.data;
  try {
    const { code } = await createAccessCode(getDb(), {
      adminUserId: admin.userId,
      planId,
      durationDays,
      maxRedemptions,
      expiresAt: expiresOn ? new Date(`${expiresOn}T23:59:59Z`) : null,
      note: note || undefined,
    });
    revalidatePath("/admin/codes");
    return { status: "created", code };
  } catch (e) {
    if (e instanceof DomainError) return { status: "error", message: e.message };
    throw e;
  }
}

export async function revokeCodeAction(formData: FormData): Promise<void> {
  const admin = await requirePlatformAdmin();
  const codeId = z.uuid().parse(formData.get("codeId"));
  await revokeAccessCode(getDb(), { adminUserId: admin.userId, codeId });
  revalidatePath("/admin/codes");
}
```

- [ ] **Step 2: Create form with the one-time code dialog** `apps/web/src/app/admin/codes/create-code-form.tsx`

```tsx
"use client";
import { Dialog } from "@base-ui/react/dialog";
import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { createCodeAction, type CreateCodeState } from "./actions";

export function CreateCodeForm() {
  const [state, action, pending] = useActionState<CreateCodeState, FormData>(createCodeAction, { status: "idle" });
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (state.status === "created") setOpen(true);
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(state.code ?? "");
      toast.success("Code copied");
    } catch {
      toast.error("Copy failed. Select the code and copy it manually.");
    }
  }

  return (
    <>
      <form action={action} className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="planId" className="text-sm font-medium">Plan</label>
          <select id="planId" name="planId" defaultValue="pro" className="h-10 rounded-md border border-rule bg-surface px-3 text-sm">
            <option value="starter">Starter</option>
            <option value="pro">Pro</option>
            <option value="agency">Agency</option>
          </select>
        </div>
        <Field id="durationDays" name="durationDays" type="number" label="Duration (days)" defaultValue={90} min={1} max={3650} required />
        <Field id="maxRedemptions" name="maxRedemptions" type="number" label="Max redemptions" defaultValue={1} min={1} max={10000} required />
        <Field id="expiresOn" name="expiresOn" type="date" label="Code expires on (optional)" />
        <div className="sm:col-span-2">
          <Field id="note" name="note" label="Note (who it's for)" maxLength={200} />
        </div>
        <div className="flex items-center gap-3 sm:col-span-2">
          <Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create code"}</Button>
          <FormMessage>{state.status === "error" ? state.message : undefined}</FormMessage>
        </div>
      </form>

      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 bg-ink/40" />
          <Dialog.Popup className="fixed top-1/2 left-1/2 flex w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-lg bg-surface p-6 shadow-lg">
            <Dialog.Title className="text-lg font-semibold">Access code created</Dialog.Title>
            <Dialog.Description className="text-sm text-muted">Copy it now. For security, it won't be shown again.</Dialog.Description>
            <code data-testid="new-code" className="rounded-md bg-ground p-3 text-center font-mono text-sm break-all select-all">{state.code}</code>
            <div className="flex justify-end gap-2">
              <Button intent="secondary" onClick={copy}>Copy</Button>
              <Dialog.Close className="h-10 rounded-md bg-accent px-4 text-sm font-medium text-accent-ink">Done</Dialog.Close>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
```

If base-ui's Dialog part names differ in the installed version, check `node_modules/@base-ui/react/dialog` exports and adjust; keep the behavior (focus trapped, Escape closes, title and description announced).

- [ ] **Step 3: Page** `apps/web/src/app/admin/codes/page.tsx`

```tsx
import { schema } from "@svp/db";
import { desc } from "drizzle-orm";
import { requirePlatformAdmin } from "@/server/admin";
import { getDb } from "@/server/db";
import { Button } from "@/components/ui/button";
import { CreateCodeForm } from "./create-code-form";
import { revokeCodeAction } from "./actions";

const fmt = (d: Date | null) => (d ? d.toLocaleDateString("en-US", { dateStyle: "medium" }) : "—");

export default async function CodesPage() {
  await requirePlatformAdmin();
  const codes = await getDb().select().from(schema.accessCodes).orderBy(desc(schema.accessCodes.createdAt)).limit(200);
  const now = new Date();
  return (
    <section className="flex flex-col gap-8">
      <h1 className="text-2xl font-semibold">Access codes</h1>
      <div className="rounded-lg border border-rule bg-surface p-6"><CreateCodeForm /></div>
      <div className="overflow-x-auto rounded-lg border border-rule bg-surface">
        <table className="w-full text-sm tabular-nums">
          <caption className="sr-only">Access codes</caption>
          <thead className="border-b border-rule text-left text-muted">
            <tr><th scope="col" className="p-3">Code</th><th scope="col" className="p-3">Plan</th><th scope="col" className="p-3">Days</th><th scope="col" className="p-3">Used</th><th scope="col" className="p-3">Expires</th><th scope="col" className="p-3">Status</th><th scope="col" className="p-3">Note</th><th scope="col" className="p-3"><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody>
            {codes.map((c) => {
              const status = c.revokedAt ? "Revoked" : c.expiresAt && c.expiresAt <= now ? "Expired" : c.redeemedCount >= c.maxRedemptions ? "Used up" : "Active";
              return (
                <tr key={c.id} className="border-b border-rule last:border-0">
                  <td className="p-3 font-mono">{c.codeHint}</td>
                  <td className="p-3">{c.planId}</td>
                  <td className="p-3">{c.durationDays}</td>
                  <td className="p-3">{c.redeemedCount} / {c.maxRedemptions}</td>
                  <td className="p-3">{fmt(c.expiresAt)}</td>
                  <td className="p-3">{status}</td>
                  <td className="p-3">{c.note ?? ""}</td>
                  <td className="p-3 text-right">
                    {status === "Active" && (
                      <form action={revokeCodeAction}>
                        <input type="hidden" name="codeId" value={c.id} />
                        <Button type="submit" intent="ghost" size="sm" aria-label={`Revoke ${c.codeHint}`}>Revoke</Button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
            {codes.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-muted">No codes yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
```

- [ ] **Step 4: Manual check and commit**

```bash
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55322/postgres pnpm --filter @svp/db make-admin you@example.test
```
As that user: `/admin/codes` → redirected to Security for MFA → set up/verify → back at codes → create a Pro 90-day code → dialog shows it once → table lists `SVP-XXXX…` Active → Revoke → status Revoked. A non-admin visiting `/admin/codes` gets a 404.

```bash
pnpm --filter @svp/web typecheck && pnpm --filter @svp/web lint
git add apps/web && git commit -m "feat(web): admin access codes: create (shown once), list, revoke"
```

---

### Task 12: E2E seed script

**Files:** `packages/db/src/scripts/e2e-seed.ts`, `packages/db/package.json` (script)

- [ ] **Step 1: Script**

```ts
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { createDb } from "../client";
import { platformAdmins } from "../schema";
import { seedPlans } from "../seed";
import { createAccessCode } from "../services/access-codes";

/** Prints {"code": "..."}: a single-use Pro code created by a throwaway platform admin. Local/CI only. */
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
if (process.env.APP_STAGE && process.env.APP_STAGE !== "local") throw new Error("e2e-seed is local/CI only");
const { db, close } = createDb(url);
await seedPlans(db);
const adminId = randomUUID();
await db.execute(sql`insert into auth.users (id, email, aud, role) values (${adminId}, ${`e2e-admin-${adminId}@example.test`}, 'authenticated', 'authenticated')`);
await db.insert(platformAdmins).values({ userId: adminId });
const { code } = await createAccessCode(db, { adminUserId: adminId, planId: "pro", durationDays: 30, maxRedemptions: 1, expiresAt: null, note: "e2e" });
await close();
console.log(JSON.stringify({ code }));
```

Add to `packages/db/package.json` scripts: `"e2e-seed": "tsx src/scripts/e2e-seed.ts"`.

- [ ] **Step 2: Verify and commit**

```bash
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55322/postgres pnpm --filter @svp/db --silent e2e-seed
```
Expected: one line `{"code":"SVP-…"}`.

```bash
git add packages/db && git commit -m "test(db): e2e seed script for an access code"
```

---

### Task 13: End-to-end tests with accessibility checks

**Files:** `apps/web/playwright.config.ts`, `apps/web/e2e/helpers.ts`, `apps/web/e2e/onboarding.spec.ts`, `apps/web/e2e/admin.spec.ts`, `apps/web/package.json` (scripts), `turbo.json`, `.gitignore`

- [ ] **Step 1: Config** `apps/web/playwright.config.ts`

```ts
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: "http://localhost:3100", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "pnpm exec next build && pnpm exec next start -p 3100",
    url: "http://localhost:3100/api/health",
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
```

Scripts in `apps/web/package.json`: `"e2e": "playwright test"`. Add `playwright-report/` and `test-results/` to the root `.gitignore`. In `turbo.json` add `"e2e": { "cache": false, "passThroughEnv": ["DATABASE_URL", "NEXT_PUBLIC_*", "CI"] }`.

- [ ] **Step 2: Helpers** `apps/web/e2e/helpers.ts`

```ts
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { execSync } from "node:child_process";
import { TOTP, Secret } from "otpauth";

const MAILPIT = "http://127.0.0.1:55324";
const DB = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:55322/postgres";
const ROOT = new URL("../../../", import.meta.url).pathname;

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
  await page.getByLabel("Work email").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByText(`We sent a 6-digit code to ${email}.`)).toBeVisible();
  await page.getByLabel("6-digit sign-in code").fill(await latestCode(email));
  await page.getByRole("button", { name: "Sign in" }).click();
}

export async function expectNoA11yViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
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
```

- [ ] **Step 3: User journey** `apps/web/e2e/onboarding.spec.ts`

```ts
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
  await page.getByLabel("Access code").fill(seedAccessCode());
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
```

- [ ] **Step 4: Admin journey** `apps/web/e2e/admin.spec.ts`

```ts
import { expect, test } from "@playwright/test";
import { expectNoA11yViolations, makeAdmin, signIn, totpCode, uniqueEmail } from "./helpers";

test("platform admin sets up MFA, creates and revokes a code", async ({ page }) => {
  const email = uniqueEmail("admin");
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
  await page.getByLabel("Note (who it's for)").fill("e2e tester");
  await page.getByRole("button", { name: "Create code" }).click();
  await expect(page.getByTestId("new-code")).toHaveText(/^SVP(-[0-9A-Z]{4}){7}$/);
  await expectNoA11yViolations(page);
  await page.getByRole("button", { name: "Done" }).click();

  const row = page.getByRole("row", { name: /e2e tester/ });
  await expect(row.getByText("Active")).toBeVisible();
  await row.getByRole("button", { name: /Revoke/ }).click();
  await expect(page.getByRole("row", { name: /e2e tester/ }).getByText("Revoked")).toBeVisible();
});
```

- [ ] **Step 5: Run**

```bash
pnpm --filter @svp/web exec playwright install chromium
pnpm --filter @svp/web e2e
```
Expected: 4 tests PASS, zero axe violations. Fix any violation in the component, not by excluding the rule.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "test(web): end-to-end journeys with axe accessibility checks"
```

---

### Task 14: CI runs the e2e suite

**Files:** `.github/workflows/ci.yml`

- [ ] **Step 1: Add after the `pnpm test` step**

```yaml
      - name: Export local Supabase keys for the web app
        run: |
          eval "$(supabase status -o env)"
          echo "NEXT_PUBLIC_SUPABASE_URL=$API_URL" >> "$GITHUB_ENV"
          echo "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$PUBLISHABLE_KEY" >> "$GITHUB_ENV"
          echo "NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=false" >> "$GITHUB_ENV"
      - run: pnpm --filter @svp/web exec playwright install --with-deps chromium
      - run: pnpm --filter @svp/web e2e
      - uses: actions/upload-artifact@v4
        if: failure()
        with:
          name: playwright-report
          path: apps/web/playwright-report
```

Check the `supabase start -x …` list: it must **not** exclude the auth service or the local mail service (Mailpit/Inbucket), because e2e reads sign-in codes from it. The current list excludes neither.

- [ ] **Step 2: Push the branch, open a draft PR, watch CI**

```bash
git add .github && git commit -m "ci: run end-to-end tests"
git push -u origin feat/foundation-1b
gh pr create --draft --base main --title "Foundation 1B: sign-in, workspace, plans and codes, platform admin" --body "Implements docs/superpowers/plans/2026-10-07-foundation-1b-auth-plans-admin.md."
gh run watch
```
Expected: CI green including e2e. If `supabase status -o env` uses different variable names, print it once in CI (`supabase status -o env`) and adjust the two `echo` lines.

---

### Task 15: Visual identity pass with Impeccable (Inspection Report, calm finish)

> **STOP — owner model switch:** before starting this task, tell the owner: "Task 15 is next. Please switch to Opus (`/model` → Opus) and reply 'continue'." Wait for the reply; do not start the task on another model.

This is the first surface with real UI, so it establishes the design system.

- [ ] **Step 1:** Invoke `/impeccable` (craft/new-work flow) for the 1B surfaces: `/sign-in`, `/onboarding`, `/app` (0-projects home + app shell), `/app/plans`, `/app/settings/security`, `/admin/codes`. Inputs:
  - Direction already chosen: **The Inspection Report, calm finish**, seed key `6b74b7d7`, confirmed brief `docs/design/briefs/projects-home.md` §3 (palette roles, 1px rules, status colors only on tags/bands, light ground).
  - References: `design-references/` (Rankly, RankPilot, Semrush empty home) for calm/airy finish only.
  - Code-led build path (no image generation in this setup).
  - Keep all behavior, labels, test ids, and accessible names unchanged (e2e tests depend on them).
- [ ] **Step 2:** Follow Impeccable through its direction contract, build, finish review, and documenter, so the run ends with `DESIGN.md` and `.impeccable/design.json` at the repo root and tokens in `apps/web/src/app/globals.css` replacing the provisional ones.
- [ ] **Step 3:** Re-run `pnpm --filter @svp/web lint && pnpm --filter @svp/web e2e` (axe must stay clean), then `/impeccable critique` and `/impeccable polish` on the same surfaces.
- [ ] **Step 4:** Commit: `git add -A && git commit -m "feat(web): visual identity for foundation screens (DESIGN.md)"`.

---

### Task 16: Docs

**Files:** `docs/adr/0014-ui-stack.md`, `docs/REQUIREMENTS.md`, `docs/ARCHITECTURE.md`, `docs/SETUP.md`, `docs/NOTES.md`

- [ ] **Step 1: ADR-0014** `docs/adr/0014-ui-stack.md`

```markdown
# ADR-0014: UI stack

- **Date:** 2026-10-07
- **Status:** Accepted

## Context
Agency dashboard with dense data views, forms, side panels, and diffs; WCAG 2.2 AA; our own visual direction (Inspection Report, calm finish), so components must be fully restylable.

## Decision
- Unstyled accessible primitives: **base-ui** (`@base-ui/react`). Styling: **Tailwind CSS v4** with tokens in `globals.css`; **cva** for variants, **clsx** for conditional classes.
- **Sonner** (toasts), **input-otp** (code inputs), **Zod** (server validation; same schemas client-side when needed).
- Added when their sub-project starts: **TanStack Table** + **Virtuoso** (tables, long lists), **recharts** (score history), **NumberFlow** (score deltas), **jsdiff** + **shiki** (change-set diffs), **cmdk** (⌘K), **motion** (only where CSS isn't enough), **React Hook Form** (larger forms).
- Accessibility checks: **eslint-plugin-jsx-a11y** (recommended rules) and **axe** in Playwright e2e.
- Auth calls only on the server; no browser Supabase client (httpOnly session cookies).

## Why
Headless primitives plus tokens give full control of the look without overriding a preset theme; picks come from a curated list where it covers the task.

## Consequences
Every new component is styled by us; DESIGN.md (from the Impeccable pass) is the reference for tokens and patterns.
```

- [ ] **Step 2: REQUIREMENTS task 1** — replace the Flow and first acceptance criterion with: "sign up / sign in with an emailed 6-digit code (passwordless) or Google"; "Sign-in, sign-out, and MFA (authenticator app) work through Supabase Auth; sessions in httpOnly cookies; code sending and verification are rate-limited." Remove "password reset" from that criterion.
- [ ] **Step 3: ARCHITECTURE** — Stack table: add row `| UI | base-ui + Tailwind v4 + cva/clsx; Sonner; input-otp | [ADR-0014](adr/0014-ui-stack.md) |`; Auth row: "email code (passwordless), Google, MFA; httpOnly cookies; server-only auth calls". Data model infrastructure: `rate_limits (key, window_start, count)` already listed — confirm.
- [ ] **Step 4: SETUP §9** — note Google sign-in needs `[auth.external.google]` credentials in Supabase and `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true`.
- [ ] **Step 5: NOTES** — add under "To revisit": "Upgrade to GitHub Pro (server-side branch protection) when a second person gets repo access; until then a local pre-push hook blocks direct pushes to main." and "Rate-limit cleanup: worker job to delete `rate_limits` rows older than a day (sub-project 2)." and "Content-Security-Policy header before launch (SECURITY.md checklist)."
- [ ] **Step 6: Commit**

```bash
git add docs && git commit -m "docs: ADR-0014 UI stack; passwordless sign-in; setup and notes"
```

---

### Task 17: Security review and merge

> **STOP — owner model switch:** before starting this task, tell the owner: "Task 17 is next. Please switch to Opus (`/model` → Opus) and reply 'continue'." Wait for the reply; do not start the task on another model.

- [ ] **Step 1:** Full local run: `pnpm typecheck && pnpm lint && pnpm test && pnpm --filter @svp/web e2e`.
- [ ] **Step 2:** Run `/security-review` on the branch (auth, sessions, admin authorization, rate limits). Fix confirmed findings with tests.
- [ ] **Step 3:** Push, wait for CI green, mark the PR ready, merge with a merge commit, delete the branch, pull `main`.

---

## Self-review notes

- **Requirements covered:** task 1 sign-in/onboarding (Tasks 4–7, passwordless per owner decision 1), task 13 access-code redemption with entitlements (Task 8) and plans as data (Task 8 reads `plans`), task 14 platform admin with MFA and audit (Tasks 9–11; audit written by the 1A services), security rules: httpOnly cookies, server-side checks in every page and action, Zod, rate limits on auth and redemption (Tasks 3, 4, 6, 8), open-redirect protection (`safeNext`).
- **Deferred:** members/invites and the owner-role RLS fix (Plan 1C), Google credentials (tester stage), CSP (pre-launch).
