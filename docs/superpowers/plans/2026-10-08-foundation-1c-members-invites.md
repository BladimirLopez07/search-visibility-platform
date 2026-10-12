# Foundation 1C: Team Members, Invitations, Owner Protection, MFA Reset — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or superpowers:subagent-driven-development) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An Owner or Admin invites people by a one-time link with a role, sees and manages members within the plan's seats, people who belong to several workspaces can switch between them, owners can never be removed or demoted by non-owners (enforced in the database), and the platform admin can reset a locked-out user's two-step verification.

**Architecture:** All member and invitation writes go through `@svp/db` services on the server with explicit role, plan, and seat checks; the database adds a second layer: `workspace_members` and `invitations` become read-only through the Supabase REST API (RLS), a check constraint stops any invitation from granting Owner, and a trigger keeps at least one Owner per workspace and blocks owner-role changes by non-owners. Invite links carry a 256-bit token stored only as a SHA-256 hash (same pattern as access codes); accepting requires signing in with the invited email. The current workspace is remembered in an httpOnly cookie and re-checked against memberships on every request. The MFA reset uses the Supabase Auth Admin API with a server-only secret key.

**Tech Stack:** Next.js 16 server actions, Drizzle + Postgres RLS and triggers, Supabase Auth (incl. Admin API via `@supabase/supabase-js`), Zod 4, base-ui Dialog/AlertDialog, Vitest, Playwright + axe.

**Owner decisions (2026-10-08):**
1. Invites are delivered as a **copy-once link** (no email provider yet). Emailing the link via Resend is a small add-on at the tester stage.
2. A **workspace switcher** is included (otherwise accepted invites are invisible to people who already own a workspace).
3. **MFA recovery = platform-admin reset** from the admin area, audited. Recovery codes later.

**Rules from REQUIREMENTS (tasks 11, 13) and `packages/core/src/plans/rules.ts`:**
- Seats per plan: Free 1, Starter 1, Pro 3, Agency 10. The Owner uses a seat. Pending invites hold a seat.
- Viewers are free and unlimited when the plan has `viewerSeats` (Starter and up); on Free a Viewer uses a seat (so Free can't invite anyone).
- Admin and Editor roles need `rolesAndApprovals` (Pro and Agency). Starter can invite Viewers only.
- Nobody can be invited as Owner. Ownership transfer is out of scope.
- Downgrades never remove people; they only block new invites and role upgrades.

**Not in this plan:** emailing invites (tester stage, Resend), ownership transfer, deleting a workspace, leaving a workspace yourself, add-on seats (the `addons` table stays unused until launch), recovery codes.

**Code layout and scale:** follow ADR-0015 (feature folders, Code map) and ADR-0016 (scale rules). This plan adds no tables; `packages/db/src/indexes.test.ts` must stay green. Plan 1C starts after the scale-rules PR (migration 0004, indexes) is merged, so its migrations are 0005 and 0006. Work on branch `feat/foundation-1c`. Commit messages and PR text carry **no AI attribution**.

**Model checkpoints (owner preference):** execute Tasks 1–17 on Sonnet. Tasks 18 (design pass) and 19 (security review) start with a STOP for a model switch to Opus.

---

## File structure (new or changed)

```
packages/core/src/workspaces/rules.ts            + seats, member-change rules, invite tokens
packages/core/src/workspaces/rules.test.ts       + tests
packages/db/src/workspaces/schema.ts             members/invitations write-locked; no owner invites
packages/db/src/workspaces/schema.test.ts        NEW: RLS + trigger tests
packages/db/src/workspaces/service.ts            + members, seats, invitations, role change, remove, my workspaces
packages/db/src/workspaces/service.test.ts       + tests
packages/db/src/accounts/service.ts              + findUserByEmail, recordMfaReset
packages/db/src/accounts/service.test.ts         NEW
packages/db/migrations/0005_members_invites_write_lock.sql   generated
packages/db/migrations/0006_owner_guard.sql                  custom (trigger)
apps/web/src/server/env.ts                       + SUPABASE_SECRET_KEY (server-only)
apps/web/src/server/supabase-admin.ts            NEW: Auth Admin client
apps/web/src/server/workspace.ts                 current workspace from cookie + list
apps/web/src/server/request.ts                   + appOrigin()
apps/web/src/lib/format.ts                       + maskEmail()
apps/web/src/components/ui/confirm-action.tsx    NEW (replaces admin/codes/revoke-button.tsx)
apps/web/src/components/ui/one-time-secret-dialog.tsx  NEW (extracted from create-code-form)
apps/web/src/components/shell/sidebar-nav.tsx    + icons
apps/web/src/app/app/layout.tsx                  nav: Members (managers only), switch link
apps/web/src/app/app/workspaces/{page,actions}.ts(x)          NEW: switcher
apps/web/src/app/app/settings/members/{page,actions,messages,invite-form,member-role-form}  NEW
apps/web/src/app/invite/[token]/{page,actions,accept-form}     NEW
apps/web/src/app/admin/users/{page,actions,find-user-form}     NEW: MFA reset
apps/web/src/app/admin/codes/{page,actions,create-code-form}   use the shared components
apps/web/test/{env,member-messages,format}.test.ts
apps/web/e2e/{helpers,members.spec,admin-users.spec}.ts
.github/workflows/ci.yml, .env.example
docs: REQUIREMENTS, ARCHITECTURE (code map), SECURITY, SETUP, NOTES
```

---

### Task 1: Branch

- [ ] **Step 1**

```bash
git checkout main && git pull && git checkout -b feat/foundation-1c
pnpm db:start   # local Supabase must be running (Docker Desktop on)
```

---

### Task 2: Core rules — seats, member changes, invite tokens

**Files:** Modify `packages/core/src/workspaces/rules.ts`, `packages/core/src/workspaces/rules.test.ts`

- [ ] **Step 1: Failing tests.** In `packages/core/src/workspaces/rules.test.ts`, replace the line `import { ACTIONS, can, ROLES } from "./rules";` with:

```ts
import {
  ACTIONS,
  can,
  checkMemberChange,
  checkSeat,
  generateInviteToken,
  hashInviteToken,
  INVITE_ROLES,
  ROLES,
  seatPlanOf,
  usesSeat,
} from "./rules";
```

and append at the end of the file:

```ts
const FREE = { seats: 1, viewerSeats: false, rolesAndApprovals: false };
const STARTER = { seats: 1, viewerSeats: true, rolesAndApprovals: false };
const PRO = { seats: 3, viewerSeats: true, rolesAndApprovals: true };

describe("usesSeat()", () => {
  it("counts everyone except Viewers on plans with free Viewer seats", () => {
    expect(usesSeat("owner", STARTER)).toBe(true);
    expect(usesSeat("viewer", STARTER)).toBe(false);
    expect(usesSeat("viewer", FREE)).toBe(true);
  });
});

describe("checkSeat()", () => {
  it("Free: the Owner fills the only seat, and Viewers use seats", () => {
    expect(checkSeat("viewer", FREE, 1)).toBe("no_seats");
  });
  it("Starter: Viewers are free; Admin and Editor aren't in the plan", () => {
    expect(checkSeat("viewer", STARTER, 1)).toBe("ok");
    expect(checkSeat("editor", STARTER, 0)).toBe("role_not_in_plan");
    expect(checkSeat("admin", STARTER, 0)).toBe("role_not_in_plan");
  });
  it("Pro: Admins and Editors use seats up to the limit; Viewers stay free", () => {
    expect(checkSeat("editor", PRO, 2)).toBe("ok");
    expect(checkSeat("admin", PRO, 3)).toBe("no_seats");
    expect(checkSeat("viewer", PRO, 3)).toBe("ok");
  });
});

describe("seatPlanOf()", () => {
  it("reads seats and the two features from a plan row", () => {
    expect(
      seatPlanOf({ limits: { seats: 3 }, features: { viewerSeats: true, rolesAndApprovals: true } }),
    ).toEqual(PRO);
  });
});

describe("checkMemberChange()", () => {
  it("needs members.manage", () => {
    expect(checkMemberChange("editor", "viewer", "editor")).toBe("forbidden");
    expect(checkMemberChange("viewer", "viewer", null)).toBe("forbidden");
  });
  it("only an Owner can change or remove an Owner", () => {
    expect(checkMemberChange("admin", "owner", null)).toBe("owner_only");
    expect(checkMemberChange("admin", "owner", "admin")).toBe("owner_only");
    expect(checkMemberChange("owner", "owner", "admin")).toBe("ok");
  });
  it("Admins manage everyone else, including other Admins", () => {
    expect(checkMemberChange("admin", "editor", "viewer")).toBe("ok");
    expect(checkMemberChange("admin", "admin", null)).toBe("ok");
  });
});

describe("invite tokens", () => {
  it("are 256-bit, URL-safe, and different every time", () => {
    const t = generateInviteToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateInviteToken()).not.toBe(t);
  });
  it("hash to a stable SHA-256 hex string", () => {
    expect(hashInviteToken("abc")).toBe(hashInviteToken("abc"));
    expect(hashInviteToken("abc")).toMatch(/^[0-9a-f]{64}$/);
  });
  it("never offer the Owner role", () => {
    expect(INVITE_ROLES).toEqual(["admin", "editor", "viewer"]);
  });
});
```

Run `pnpm --filter @svp/core test` → FAIL (exports missing).

- [ ] **Step 2: Implement.** Append to `packages/core/src/workspaces/rules.ts`, and add `import { createHash, randomBytes } from "node:crypto";` as its first line:

```ts
/** Roles an invitation or role change can grant. Owner is never granted in v1 (no ownership transfer). */
export type InviteRole = Exclude<Role, "owner">;
export const INVITE_ROLES: readonly InviteRole[] = ["admin", "editor", "viewer"];
export const isInviteRole = (value: string): value is InviteRole => (INVITE_ROLES as readonly string[]).includes(value);

export const INVITE_TTL_DAYS = 7;

/** 256-bit random token for an invite link. Only its hash is stored. */
export function generateInviteToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** The parts of a plan that decide who can join (REQUIREMENTS task 13). */
export type SeatPlan = { seats: number; viewerSeats: boolean; rolesAndApprovals: boolean };

export const seatPlanOf = (plan: {
  limits: { seats: number };
  features: { viewerSeats: boolean; rolesAndApprovals: boolean };
}): SeatPlan => ({ seats: plan.limits.seats, viewerSeats: plan.features.viewerSeats, rolesAndApprovals: plan.features.rolesAndApprovals });

/** Whether a member or pending invite with this role takes a seat on this plan. */
export function usesSeat(role: Role, plan: SeatPlan): boolean {
  return !(role === "viewer" && plan.viewerSeats);
}

export type SeatDecision = "ok" | "role_not_in_plan" | "no_seats";

/** Can one more person hold `role`? `seatsUsed` counts members and pending invites that take a seat. */
export function checkSeat(role: InviteRole, plan: SeatPlan, seatsUsed: number): SeatDecision {
  if ((role === "admin" || role === "editor") && !plan.rolesAndApprovals) return "role_not_in_plan";
  if (usesSeat(role, plan) && seatsUsed >= plan.seats) return "no_seats";
  return "ok";
}

export type MemberChangeDecision = "ok" | "forbidden" | "owner_only";

/** Can `actor` change a member from `from` to `to` (null = remove)? Plan, seat, and last-owner checks are separate. */
export function checkMemberChange(actor: Role, from: Role, _to: InviteRole | null): MemberChangeDecision {
  if (!can(actor, "members.manage")) return "forbidden";
  if (from === "owner" && actor !== "owner") return "owner_only";
  return "ok";
}
```

- [ ] **Step 3: Verify and commit**

```bash
pnpm --filter @svp/core test && (cd packages/core && npx tsc --noEmit)
git add packages/core && git commit -m "feat(core): seat, member-change, and invite-token rules"
```
Expected: all core tests PASS.

---
### Task 3: Database — write-lock members and invitations, no Owner invites, owner guard trigger

Why: Supabase serves every `public` table over its REST API to any signed-in user, limited only by RLS. Today an Owner or Admin could call that API with their own login to add members without an invite (bypassing seats), or grant Owner. All legitimate writes already go through our server (admin connection with explicit checks), so these tables become **read-only** through RLS. A check constraint makes Owner invitations impossible, and a trigger keeps at least one Owner per workspace and blocks owner-role changes by any signed-in non-owner (defense in depth if a write policy is ever added back).

**Files:** Modify `packages/db/src/workspaces/schema.ts`; create `packages/db/src/workspaces/schema.test.ts`; generated `packages/db/migrations/0005_*.sql`; custom `packages/db/migrations/0006_owner_guard.sql`

- [ ] **Step 1: Failing tests** `packages/db/src/workspaces/schema.test.ts`

```ts
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanup, close, createTestUser, db, rejectionMessage, trackWorkspace } from "../../test/helpers";
import type { Tx } from "../client";
import { asUser } from "../rls";
import { invitations, workspaceMembers, workspaces } from "./schema";

let owner: string, admin: string, outsider: string, ws: string;

beforeAll(async () => {
  owner = await createTestUser();
  admin = await createTestUser();
  outsider = await createTestUser();
  const [w] = await db.insert(workspaces).values({ name: "Guarded", createdBy: owner }).returning();
  ws = w!.id;
  trackWorkspace(ws);
  await db.insert(workspaceMembers).values([
    { workspaceId: ws, userId: owner, role: "owner" },
    { workspaceId: ws, userId: admin, role: "admin" },
  ]);
});

afterAll(async () => {
  await cleanup();
  await close();
});

const member = (userId: string) => and(eq(workspaceMembers.workspaceId, ws), eq(workspaceMembers.userId, userId));
const invite = (role: "owner" | "admin" | "editor" | "viewer", invitedBy: string) => ({
  workspaceId: ws,
  email: `invitee-${role}-${Math.random().toString(36).slice(2)}@example.test`,
  role,
  tokenHash: `hash-${Math.random().toString(36).slice(2)}`,
  invitedBy,
  expiresAt: new Date(Date.now() + 86_400_000),
});

/** Bypasses RLS (database owner) but carries a signed-in user's identity, like any future write path as that user. */
function withIdentity<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    const claims = JSON.stringify({ sub: userId, role: "authenticated" });
    await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true), set_config('request.jwt.claim.sub', ${userId}, true)`);
    return fn(tx);
  });
}

describe("REST API access (RLS)", () => {
  it("members can read members but never write them", async () => {
    expect(await asUser(db, { sub: admin }, (tx) => tx.select().from(workspaceMembers).where(eq(workspaceMembers.workspaceId, ws)))).toHaveLength(2);
    expect(
      await rejectionMessage(asUser(db, { sub: admin }, (tx) => tx.insert(workspaceMembers).values({ workspaceId: ws, userId: outsider, role: "admin" }))),
    ).toMatch(/row-level security/);
    expect(await asUser(db, { sub: owner }, (tx) => tx.update(workspaceMembers).set({ role: "viewer" }).where(member(admin)).returning())).toEqual([]);
    expect(await asUser(db, { sub: admin }, (tx) => tx.delete(workspaceMembers).where(member(owner)).returning())).toEqual([]);
  });

  it("owners and admins can read invitations but not create them", async () => {
    await db.insert(invitations).values(invite("viewer", owner));
    expect((await asUser(db, { sub: admin }, (tx) => tx.select().from(invitations).where(eq(invitations.workspaceId, ws)))).length).toBeGreaterThan(0);
    expect(await asUser(db, { sub: outsider }, (tx) => tx.select().from(invitations).where(eq(invitations.workspaceId, ws)))).toEqual([]);
    expect(await rejectionMessage(asUser(db, { sub: admin }, (tx) => tx.insert(invitations).values(invite("editor", admin))))).toMatch(
      /row-level security/,
    );
  });
});

describe("database guards", () => {
  it("no invitation can grant the Owner role", async () => {
    expect(await rejectionMessage(db.insert(invitations).values(invite("owner", owner)))).toMatch(/invitations_role_not_owner/);
  });

  it("a workspace always keeps at least one Owner", async () => {
    expect(await rejectionMessage(db.update(workspaceMembers).set({ role: "admin" }).where(member(owner)))).toMatch(/at least one owner/);
    expect(await rejectionMessage(db.delete(workspaceMembers).where(member(owner)))).toMatch(/at least one owner/);
  });

  it("with two Owners, one can step down", async () => {
    await db.insert(workspaceMembers).values({ workspaceId: ws, userId: outsider, role: "owner" });
    await db.update(workspaceMembers).set({ role: "viewer" }).where(member(outsider));
    await db.delete(workspaceMembers).where(member(outsider));
    expect(await db.select().from(workspaceMembers).where(member(outsider))).toEqual([]);
  });

  it("a signed-in non-owner can never grant, change, or remove the Owner role", async () => {
    expect(await rejectionMessage(withIdentity(admin, (tx) => tx.update(workspaceMembers).set({ role: "owner" }).where(member(admin))))).toMatch(
      /only an owner/,
    );
    expect(await rejectionMessage(withIdentity(admin, (tx) => tx.delete(workspaceMembers).where(member(owner))))).toMatch(/only an owner/);
    await withIdentity(owner, (tx) => tx.update(workspaceMembers).set({ role: "owner" }).where(member(admin)));
    await withIdentity(owner, (tx) => tx.update(workspaceMembers).set({ role: "admin" }).where(member(admin)));
    expect((await db.select().from(workspaceMembers).where(member(admin)))[0]?.role).toBe("admin");
  });

  it("deleting a workspace still removes its members", async () => {
    const [temp] = await db.insert(workspaces).values({ name: "Temp", createdBy: owner }).returning();
    await db.insert(workspaceMembers).values({ workspaceId: temp!.id, userId: owner, role: "owner" });
    await db.delete(workspaces).where(eq(workspaces.id, temp!.id));
    expect(await db.select().from(workspaceMembers).where(eq(workspaceMembers.workspaceId, temp!.id))).toEqual([]);
  });
});
```

Run `pnpm --filter @svp/db test -- src/workspaces/schema.test.ts` → FAIL (writes allowed, no constraint, no trigger).

- [ ] **Step 2: Schema.** In `packages/db/src/workspaces/schema.ts`:
  - Change the `drizzle-orm/pg-core` import to include `check`:
    `import { check, index, pgEnum, pgPolicy, pgTable, primaryKey, text, timestamp, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";`
  - In `workspaceMembers`, delete the three policies `members_insert_owner_admin`, `members_update_owner_admin`, `members_delete_owner_admin` and put this comment above `members_select_member`:
    `// Read-only through the REST API: every write goes through @svp/db services on the server (explicit checks).`
  - Replace the `invitations` extra-config array (the `invitations_all_owner_admin` policy) with:

```ts
  (t) => [
    // Indexes from ADR-0016 (migration 0004); keep them.
    index("invitations_workspace_idx").on(t.workspaceId),
    index("invitations_invited_by_idx").on(t.invitedBy),
    // Owners grant no ownership by invitation (no ownership transfer in v1).
    check("invitations_role_not_owner", sql`${t.role} <> 'owner'`),
    // Read-only through the REST API; created, revoked, and accepted by @svp/db services on the server.
    pgPolicy("invitations_select_owner_admin", { for: "select", to: authenticatedRole, using: ownerOrAdmin(t.workspaceId) }),
  ],
```

- [ ] **Step 3: Generated migration**

```bash
pnpm --filter @svp/db exec drizzle-kit generate --name members_invites_write_lock
cat packages/db/migrations/0005_members_invites_write_lock.sql
```
Expected content: `DROP POLICY "members_insert_owner_admin"`, `"members_update_owner_admin"`, `"members_delete_owner_admin"`, `"invitations_all_owner_admin"`; `CREATE POLICY "invitations_select_owner_admin"`; `ADD CONSTRAINT "invitations_role_not_owner" CHECK`. Nothing else.

- [ ] **Step 4: Custom migration for the trigger**

```bash
pnpm --filter @svp/db exec drizzle-kit generate --custom --name owner_guard
```

Fill `packages/db/migrations/0006_owner_guard.sql` with:

```sql
create or replace function app.guard_owner_role() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid := coalesce(new.workspace_id, old.workspace_id);
  actor uuid := (select auth.uid());
begin
  -- A signed-in user who is not an owner of this workspace can never grant, change, or remove the owner role.
  -- (Server-side services run without a user identity and enforce this in code.)
  if actor is not null and not exists (
    select 1 from public.workspace_members m where m.workspace_id = ws and m.user_id = actor and m.role = 'owner'
  ) then
    if (tg_op <> 'DELETE' and new.role = 'owner') or (tg_op <> 'INSERT' and old.role = 'owner') then
      raise exception 'only an owner can change the owner role' using errcode = '42501';
    end if;
  end if;

  -- Every workspace keeps at least one owner (not checked when the workspace itself is being deleted).
  if tg_op <> 'INSERT' and old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner')
    and exists (select 1 from public.workspaces w where w.id = old.workspace_id)
    and not exists (
      select 1 from public.workspace_members m
      where m.workspace_id = old.workspace_id and m.role = 'owner' and m.user_id <> old.user_id
    ) then
    raise exception 'a workspace must keep at least one owner' using errcode = '23514';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
--> statement-breakpoint
revoke all on function app.guard_owner_role() from public;
--> statement-breakpoint
drop trigger if exists guard_owner_role on public.workspace_members;
--> statement-breakpoint
create trigger guard_owner_role
  before insert or update or delete on public.workspace_members
  for each row execute function app.guard_owner_role();
```

Note: deleting the auth user who is a workspace's only Owner is now refused until the workspace is deleted first. Test helpers already delete workspaces before users.

- [ ] **Step 5: Migrate and test**

```bash
pnpm db:migrate && pnpm --filter @svp/db test && (cd packages/db && npx tsc --noEmit)
```
Expected: all db tests PASS, including the existing `src/rls.test.ts` ("gives a viewer read access but no writes" still rejects).

- [ ] **Step 6: Commit**

```bash
git add packages/db && git commit -m "feat(db): read-only members/invitations via RLS, no Owner invites, owner guard trigger"
```

---

### Task 4: Database services — members, seats, my workspaces

**Files:** Modify `packages/db/src/workspaces/service.ts`, `packages/db/src/workspaces/service.test.ts`

- [ ] **Step 1: Failing tests.** In `packages/db/src/workspaces/service.test.ts`, change the imports to:

```ts
import { DomainError } from "@svp/core";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanup, close, createTestUser, db, trackWorkspace } from "../../test/helpers";
import { auditLog } from "../audit/schema";
import { entitlements } from "../plans/schema";
import { seedPlans } from "../plans/service";
import { invitations, workspaceMembers } from "./schema";
import { countSeatsUsed, createWorkspace, getMemberRole, listMembers, listUserWorkspaces } from "./service";
```

Append:

```ts
const PRO_SEATS = { seats: 3, viewerSeats: true, rolesAndApprovals: true };

describe("listMembers()", () => {
  it("lists members oldest first with role and sign-in email", async () => {
    const editor = await createTestUser();
    const ws = await createWorkspace(db, { userId: user, name: "Members test" });
    trackWorkspace(ws.id);
    await db.insert(workspaceMembers).values({ workspaceId: ws.id, userId: editor, role: "editor" });
    const members = await listMembers(db, ws.id);
    expect(members.map((m) => [m.userId, m.role])).toEqual([
      [user, "owner"],
      [editor, "editor"],
    ]);
    expect(members[1]?.email).toBe(`test-${editor}@example.test`);
  });
});

describe("countSeatsUsed()", () => {
  it("counts members and live invites that take a seat; free Viewers, expired and accepted invites don't count", async () => {
    const editor = await createTestUser();
    const viewer = await createTestUser();
    const ws = await createWorkspace(db, { userId: user, name: "Seats test" });
    trackWorkspace(ws.id);
    await db.insert(workspaceMembers).values([
      { workspaceId: ws.id, userId: editor, role: "editor" },
      { workspaceId: ws.id, userId: viewer, role: "viewer" },
    ]);
    const base = { workspaceId: ws.id, invitedBy: user };
    const day = 86_400_000;
    await db.insert(invitations).values([
      { ...base, email: "live@example.test", role: "admin", tokenHash: `s1-${ws.id}`, expiresAt: new Date(Date.now() + day) },
      { ...base, email: "viewer@example.test", role: "viewer", tokenHash: `s2-${ws.id}`, expiresAt: new Date(Date.now() + day) },
      { ...base, email: "old@example.test", role: "editor", tokenHash: `s3-${ws.id}`, expiresAt: new Date(Date.now() - day) },
      { ...base, email: "done@example.test", role: "editor", tokenHash: `s4-${ws.id}`, expiresAt: new Date(Date.now() + day), acceptedAt: new Date() },
    ]);
    // owner + editor + live admin invite
    expect(await countSeatsUsed(db, ws.id, PRO_SEATS)).toBe(3);
    // on a plan without free Viewer seats, the viewer member and viewer invite count too
    expect(await countSeatsUsed(db, ws.id, { ...PRO_SEATS, viewerSeats: false })).toBe(5);
  });
});

describe("listUserWorkspaces()", () => {
  it("lists the user's workspaces oldest membership first, with their role", async () => {
    const other = await createTestUser();
    const own = await createWorkspace(db, { userId: other, name: "Own" });
    const agency = await createWorkspace(db, { userId: user, name: "Agency" });
    trackWorkspace(own.id);
    trackWorkspace(agency.id);
    await db.insert(workspaceMembers).values({ workspaceId: agency.id, userId: other, role: "editor" });
    expect(await listUserWorkspaces(db, other)).toEqual([
      { id: own.id, name: "Own", role: "owner" },
      { id: agency.id, name: "Agency", role: "editor" },
    ]);
  });
});
```

Run `pnpm --filter @svp/db test -- src/workspaces/service.test.ts` → FAIL. (`entitlements` and `DomainError` imports are used by Tasks 5–6 tests in this file.)

- [ ] **Step 2: Implement.** In `packages/db/src/workspaces/service.ts` replace the imports with:

```ts
import { DomainError, isRole, usesSeat, type Role, type SeatPlan } from "@svp/core";
import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";
import { profiles } from "../accounts/schema";
import { writeAudit } from "../audit/service";
import type { DbOrTx } from "../client";
import { invitations, workspaceMembers, workspaces } from "./schema";
```

and append:

```ts
export type MemberRow = { userId: string; role: Role; email: string | null; fullName: string | null; joinedAt: Date };

/** Trusted read (bypasses RLS): call only after checking the caller can see this workspace's members. */
export async function listMembers(db: DbOrTx, workspaceId: string): Promise<MemberRow[]> {
  return db
    .select({
      userId: workspaceMembers.userId,
      role: workspaceMembers.role,
      email: sql<string | null>`(select u.email from auth.users u where u.id = ${workspaceMembers.userId})`,
      fullName: profiles.fullName,
      joinedAt: workspaceMembers.createdAt,
    })
    .from(workspaceMembers)
    .leftJoin(profiles, eq(profiles.userId, workspaceMembers.userId))
    .where(eq(workspaceMembers.workspaceId, workspaceId))
    .orderBy(asc(workspaceMembers.createdAt));
}

/** Members and live (unaccepted, unexpired) invites that take a seat on this plan. */
export async function countSeatsUsed(db: DbOrTx, workspaceId: string, plan: SeatPlan, now: Date = new Date()): Promise<number> {
  const members = await db.select({ role: workspaceMembers.role }).from(workspaceMembers).where(eq(workspaceMembers.workspaceId, workspaceId));
  const pending = await db
    .select({ role: invitations.role })
    .from(invitations)
    .where(and(eq(invitations.workspaceId, workspaceId), isNull(invitations.acceptedAt), gt(invitations.expiresAt, now)));
  return [...members, ...pending].filter((r) => usesSeat(r.role, plan)).length;
}

export type UserWorkspace = { id: string; name: string; role: Role };

/** Pass an `asUser` transaction from the web app so RLS applies. */
export async function listUserWorkspaces(db: DbOrTx, userId: string): Promise<UserWorkspace[]> {
  return db
    .select({ id: workspaces.id, name: workspaces.name, role: workspaceMembers.role })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(eq(workspaceMembers.userId, userId))
    .orderBy(asc(workspaceMembers.createdAt));
}
```

(`DomainError` and `isRole` stay imported; existing functions use them.)

- [ ] **Step 3: Verify and commit**

```bash
pnpm --filter @svp/db test && (cd packages/db && npx tsc --noEmit)
git add packages/db && git commit -m "feat(db): list members, count seats, list a user's workspaces"
```

---
### Task 5: Database services — invitations (create, list, revoke, look up, accept)

**Files:** Modify `packages/db/src/workspaces/service.ts`, `packages/db/src/workspaces/service.test.ts`

- [ ] **Step 1: Failing tests.** In `packages/db/src/workspaces/service.test.ts`, change `import { DomainError } from "@svp/core";` to `import { DomainError, hashInviteToken } from "@svp/core";` and extend the `./service` import to:

```ts
import {
  acceptInvitation,
  countSeatsUsed,
  createInvitation,
  createWorkspace,
  getInvitationForToken,
  getMemberRole,
  listMembers,
  listPendingInvitations,
  listUserWorkspaces,
  revokeInvitation,
} from "./service";
```

Append:

```ts
/** A workspace on Pro (3 seats, Admin/Editor roles, free Viewers) owned by `user`. */
async function proWorkspace(name: string) {
  const ws = await createWorkspace(db, { userId: user, name });
  trackWorkspace(ws.id);
  await db.insert(entitlements).values({ workspaceId: ws.id, planId: "pro", source: "manual", startsAt: new Date(Date.now() - 1000), endsAt: null });
  return ws;
}

const domainCode = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof DomainError) return e.code;
    throw e;
  }
  throw new Error("expected a DomainError");
};

describe("createInvitation()", () => {
  it("returns a one-time token, stores only its hash, and audits without the email", async () => {
    const ws = await proWorkspace("Invite test");
    const res = await createInvitation(db, { actorUserId: user, workspaceId: ws.id, email: " New@Example.TEST ", role: "editor" });
    expect(res.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const [row] = await db.select().from(invitations).where(eq(invitations.id, res.id));
    expect(row?.email).toBe("new@example.test");
    expect(row?.tokenHash).not.toContain(res.token);
    const [audit] = await db.select().from(auditLog).where(and(eq(auditLog.targetId, res.id), eq(auditLog.action, "invitation.created")));
    expect(JSON.stringify(audit?.metadata)).not.toContain("new@example.test");
  });

  it("enforces role, seats, duplicates, and permissions", async () => {
    const ws = await proWorkspace("Invite limits");
    const viewer = await createTestUser();
    await db.insert(workspaceMembers).values({ workspaceId: ws.id, userId: viewer, role: "viewer" });
    const inv = (email: string, role: "admin" | "editor" | "viewer", actorUserId = user) =>
      createInvitation(db, { actorUserId, workspaceId: ws.id, email, role });
    expect(await domainCode(inv("a@example.test", "editor", viewer))).toBe("forbidden");
    await inv("a@example.test", "editor");
    expect(await domainCode(inv("a@example.test", "viewer"))).toBe("already_invited");
    expect(await domainCode(inv(`test-${viewer}@example.test`, "editor"))).toBe("already_member");
    await inv("b@example.test", "admin"); // owner + 2 invites = 3 of 3 seats
    expect(await domainCode(inv("c@example.test", "editor"))).toBe("no_seats");
    await inv("d@example.test", "viewer"); // Viewers are free on Pro
    expect(await domainCode(createInvitation(db, { actorUserId: user, workspaceId: ws.id, email: "e@example.test", role: "owner" as never }))).toBe(
      "invalid_role",
    );
  });

  it("allows only Viewers on a plan without Admin/Editor roles", async () => {
    const ws = await createWorkspace(db, { userId: user, name: "Starter invites" });
    trackWorkspace(ws.id);
    await db.insert(entitlements).values({ workspaceId: ws.id, planId: "starter", source: "manual", startsAt: new Date(Date.now() - 1000), endsAt: null });
    expect(await domainCode(createInvitation(db, { actorUserId: user, workspaceId: ws.id, email: "x@example.test", role: "editor" }))).toBe(
      "role_not_in_plan",
    );
    await createInvitation(db, { actorUserId: user, workspaceId: ws.id, email: "x@example.test", role: "viewer" });
  });
});

describe("invitation lifecycle", () => {
  it("lists, looks up, accepts once for the invited email, and revokes", async () => {
    const ws = await proWorkspace("Lifecycle");
    const invitee = await createTestUser();
    const inviteeEmail = `test-${invitee}@example.test`;
    const { id, token } = await createInvitation(db, { actorUserId: user, workspaceId: ws.id, email: inviteeEmail, role: "editor" });

    expect((await listPendingInvitations(db, ws.id)).map((i) => i.id)).toEqual([id]);
    expect(await getInvitationForToken(db, token)).toMatchObject({ workspaceName: "Lifecycle", role: "editor", email: inviteeEmail, status: "valid" });
    expect(await getInvitationForToken(db, "x".repeat(43))).toBeNull();

    const stranger = await createTestUser();
    expect(await domainCode(acceptInvitation(db, { token, userId: stranger, email: `test-${stranger}@example.test` }))).toBe("wrong_email");

    expect(await acceptInvitation(db, { token, userId: invitee, email: inviteeEmail.toUpperCase() })).toEqual({ workspaceId: ws.id });
    expect(await getMemberRole(db, ws.id, invitee)).toBe("editor");
    expect(await listPendingInvitations(db, ws.id)).toEqual([]);
    expect((await getInvitationForToken(db, token))?.status).toBe("accepted");
    expect(await domainCode(acceptInvitation(db, { token, userId: invitee, email: inviteeEmail }))).toBe("invite_used");

    const second = await createInvitation(db, { actorUserId: user, workspaceId: ws.id, email: "later@example.test", role: "viewer" });
    expect(await domainCode(revokeInvitation(db, { actorUserId: invitee, workspaceId: ws.id, invitationId: second.id }))).toBe("forbidden");
    await revokeInvitation(db, { actorUserId: user, workspaceId: ws.id, invitationId: second.id });
    expect(await getInvitationForToken(db, second.token)).toBeNull();
  });

  it("refuses expired invitations", async () => {
    const ws = await proWorkspace("Expired");
    const invitee = await createTestUser();
    const email = `test-${invitee}@example.test`;
    const token = "e".repeat(43);
    await db.insert(invitations).values({
      workspaceId: ws.id,
      email,
      role: "viewer",
      tokenHash: hashInviteToken(token),
      invitedBy: user,
      expiresAt: new Date(Date.now() - 1000),
    });
    expect((await getInvitationForToken(db, token))?.status).toBe("expired");
    expect(await domainCode(acceptInvitation(db, { token, userId: invitee, email }))).toBe("invite_expired");
  });
});
```

Run → FAIL (functions missing).

- [ ] **Step 2: Implement.** In `packages/db/src/workspaces/service.ts`:
  - Replace the `@svp/core` import with:
    `import { can, checkSeat, DomainError, generateInviteToken, hashInviteToken, INVITE_TTL_DAYS, isInviteRole, isRole, seatPlanOf, usesSeat, type InviteRole, type Role, type SeatPlan } from "@svp/core";`
  - Add `import { getWorkspacePlan } from "../plans/service";` after the audit import.
  - Append:

```ts
const DAY_MS = 86_400_000;

/** Serializes seat-changing writes per workspace so two at once can't both take the last seat. */
const lockWorkspace = (tx: DbOrTx, workspaceId: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtext(${workspaceId}))`);

async function requireManager(db: DbOrTx, workspaceId: string, userId: string): Promise<Role> {
  const role = await getMemberRole(db, workspaceId, userId);
  if (!role || !can(role, "members.manage")) throw new DomainError("forbidden");
  return role;
}

export type CreateInvitationInput = { actorUserId: string; workspaceId: string; email: string; role: InviteRole };

/** Returns the plaintext token exactly once; only its hash is stored. */
export async function createInvitation(
  db: DbOrTx,
  input: CreateInvitationInput,
  now: Date = new Date(),
): Promise<{ id: string; token: string; expiresAt: Date }> {
  const email = input.email.trim().toLowerCase();
  if (!isInviteRole(input.role)) throw new DomainError("invalid_role");
  await requireManager(db, input.workspaceId, input.actorUserId);

  return db.transaction(async (tx) => {
    await lockWorkspace(tx, input.workspaceId);
    const [member] = await tx
      .select({ userId: workspaceMembers.userId })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, input.workspaceId),
          sql`${workspaceMembers.userId} in (select u.id from auth.users u where lower(u.email) = ${email})`,
        ),
      )
      .limit(1);
    if (member) throw new DomainError("already_member");
    const [pending] = await tx
      .select({ id: invitations.id })
      .from(invitations)
      .where(and(eq(invitations.workspaceId, input.workspaceId), eq(invitations.email, email), isNull(invitations.acceptedAt), gt(invitations.expiresAt, now)))
      .limit(1);
    if (pending) throw new DomainError("already_invited");

    const plan = seatPlanOf(await getWorkspacePlan(tx, input.workspaceId, now));
    const decision = checkSeat(input.role, plan, await countSeatsUsed(tx, input.workspaceId, plan, now));
    if (decision !== "ok") throw new DomainError(decision);

    const token = generateInviteToken();
    const expiresAt = new Date(now.getTime() + INVITE_TTL_DAYS * DAY_MS);
    const [row] = await tx
      .insert(invitations)
      .values({ workspaceId: input.workspaceId, email, role: input.role, tokenHash: hashInviteToken(token), invitedBy: input.actorUserId, expiresAt })
      .returning({ id: invitations.id });
    if (!row) throw new Error("invitation insert returned no row");
    await writeAudit(tx, {
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      actorType: "user",
      action: "invitation.created",
      targetType: "invitation",
      targetId: row.id,
      metadata: { role: input.role },
    });
    return { id: row.id, token, expiresAt };
  });
}

export type PendingInvitation = { id: string; email: string; role: Role; expiresAt: Date };

export async function listPendingInvitations(db: DbOrTx, workspaceId: string, now: Date = new Date()): Promise<PendingInvitation[]> {
  return db
    .select({ id: invitations.id, email: invitations.email, role: invitations.role, expiresAt: invitations.expiresAt })
    .from(invitations)
    .where(and(eq(invitations.workspaceId, workspaceId), isNull(invitations.acceptedAt), gt(invitations.expiresAt, now)))
    .orderBy(asc(invitations.createdAt));
}

export async function revokeInvitation(db: DbOrTx, input: { actorUserId: string; workspaceId: string; invitationId: string }): Promise<void> {
  await requireManager(db, input.workspaceId, input.actorUserId);
  await db.transaction(async (tx) => {
    const deleted = await tx
      .delete(invitations)
      .where(and(eq(invitations.id, input.invitationId), eq(invitations.workspaceId, input.workspaceId), isNull(invitations.acceptedAt)))
      .returning({ id: invitations.id });
    if (!deleted.length) throw new DomainError("not_found");
    await writeAudit(tx, {
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      actorType: "user",
      action: "invitation.revoked",
      targetType: "invitation",
      targetId: input.invitationId,
    });
  });
}

export type InvitationView = {
  id: string;
  workspaceId: string;
  workspaceName: string;
  role: Role;
  email: string;
  status: "valid" | "expired" | "accepted";
};

/** For the invite page. Only someone holding the token can look it up. */
export async function getInvitationForToken(db: DbOrTx, token: string, now: Date = new Date()): Promise<InvitationView | null> {
  const [row] = await db
    .select({
      id: invitations.id,
      workspaceId: invitations.workspaceId,
      workspaceName: workspaces.name,
      role: invitations.role,
      email: invitations.email,
      expiresAt: invitations.expiresAt,
      acceptedAt: invitations.acceptedAt,
    })
    .from(invitations)
    .innerJoin(workspaces, eq(workspaces.id, invitations.workspaceId))
    .where(eq(invitations.tokenHash, hashInviteToken(token)))
    .limit(1);
  if (!row) return null;
  const status = row.acceptedAt ? "accepted" : row.expiresAt <= now ? "expired" : "valid";
  return { id: row.id, workspaceId: row.workspaceId, workspaceName: row.workspaceName, role: row.role, email: row.email, status };
}

/** `email` must be the signed-in user's verified email (from the session), never form input. */
export async function acceptInvitation(
  db: DbOrTx,
  input: { token: string; userId: string; email: string },
  now: Date = new Date(),
): Promise<{ workspaceId: string }> {
  return db.transaction(async (tx) => {
    const [inv] = await tx.select().from(invitations).where(eq(invitations.tokenHash, hashInviteToken(input.token))).limit(1).for("update");
    if (!inv) throw new DomainError("invalid_invite");
    if (inv.acceptedAt) throw new DomainError("invite_used");
    if (inv.expiresAt <= now) throw new DomainError("invite_expired");
    if (inv.email !== input.email.trim().toLowerCase()) throw new DomainError("wrong_email");
    const existing = await getMemberRole(tx, inv.workspaceId, input.userId);
    if (!existing) {
      // The seat was reserved when the invite was created, so seats aren't re-checked here.
      await tx.insert(workspaceMembers).values({ workspaceId: inv.workspaceId, userId: input.userId, role: inv.role });
    }
    await tx.update(invitations).set({ acceptedAt: now }).where(eq(invitations.id, inv.id));
    await writeAudit(tx, {
      workspaceId: inv.workspaceId,
      actorUserId: input.userId,
      actorType: "user",
      action: "invitation.accepted",
      targetType: "invitation",
      targetId: inv.id,
      metadata: { role: inv.role, alreadyMember: Boolean(existing) },
    });
    return { workspaceId: inv.workspaceId };
  });
}
```

- [ ] **Step 3: Verify and commit**

```bash
pnpm --filter @svp/db test && (cd packages/db && npx tsc --noEmit)
git add packages/db && git commit -m "feat(db): invitations with hashed one-time tokens, seat checks, and audit"
```

---

### Task 6: Database services — change a member's role, remove a member

**Files:** Modify `packages/db/src/workspaces/service.ts`, `packages/db/src/workspaces/service.test.ts`

- [ ] **Step 1: Failing tests.** Add `changeMemberRole` and `removeMember` to the `./service` import, and append:

```ts
describe("changeMemberRole() and removeMember()", () => {
  it("lets managers change and remove members within the plan, and protects the Owner", async () => {
    const ws = await proWorkspace("Roles");
    const admin = await createTestUser();
    const editor = await createTestUser();
    const viewer = await createTestUser();
    await db.insert(workspaceMembers).values([
      { workspaceId: ws.id, userId: admin, role: "admin" },
      { workspaceId: ws.id, userId: editor, role: "editor" },
      { workspaceId: ws.id, userId: viewer, role: "viewer" },
    ]);
    const change = (actorUserId: string, userId: string, role: "admin" | "editor" | "viewer") =>
      changeMemberRole(db, { actorUserId, workspaceId: ws.id, userId, role });

    expect(await domainCode(change(editor, viewer, "editor"))).toBe("forbidden");
    expect(await domainCode(change(admin, user, "admin"))).toBe("owner_only");
    expect(await domainCode(removeMember(db, { actorUserId: admin, workspaceId: ws.id, userId: user }))).toBe("owner_only");
    expect(await domainCode(change(user, user, "admin"))).toBe("last_owner");
    expect(await domainCode(removeMember(db, { actorUserId: user, workspaceId: ws.id, userId: user }))).toBe("last_owner");

    // owner + admin + editor = 3 of 3 seats: a Viewer can't become an Editor until a seat frees up
    expect(await domainCode(change(admin, viewer, "editor"))).toBe("no_seats");
    await change(admin, editor, "viewer");
    await change(admin, viewer, "editor");
    expect(await getMemberRole(db, ws.id, viewer)).toBe("editor");

    await removeMember(db, { actorUserId: admin, workspaceId: ws.id, userId: editor });
    expect(await getMemberRole(db, ws.id, editor)).toBeNull();
    expect(await domainCode(removeMember(db, { actorUserId: admin, workspaceId: ws.id, userId: editor }))).toBe("not_found");

    const actions = (await db.select({ action: auditLog.action }).from(auditLog).where(eq(auditLog.workspaceId, ws.id))).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["member.role_changed", "member.removed"]));
  });
});
```

Run → FAIL.

- [ ] **Step 2: Implement.** Append to `packages/db/src/workspaces/service.ts` (and add `checkMemberChange` to the `@svp/core` import):

```ts
async function ownerCount(tx: DbOrTx, workspaceId: string): Promise<number> {
  const rows = await tx
    .select({ userId: workspaceMembers.userId })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.role, "owner")));
  return rows.length;
}

export async function changeMemberRole(
  db: DbOrTx,
  input: { actorUserId: string; workspaceId: string; userId: string; role: InviteRole },
  now: Date = new Date(),
): Promise<void> {
  if (!isInviteRole(input.role)) throw new DomainError("invalid_role");
  await db.transaction(async (tx) => {
    await lockWorkspace(tx, input.workspaceId);
    const actor = await getMemberRole(tx, input.workspaceId, input.actorUserId);
    if (!actor) throw new DomainError("forbidden");
    const target = await getMemberRole(tx, input.workspaceId, input.userId);
    if (!target) throw new DomainError("not_found");
    const decision = checkMemberChange(actor, target, input.role);
    if (decision !== "ok") throw new DomainError(decision);
    if (target === input.role) return;
    if (target === "owner" && (await ownerCount(tx, input.workspaceId)) <= 1) throw new DomainError("last_owner");

    const plan = seatPlanOf(await getWorkspacePlan(tx, input.workspaceId, now));
    const usedByOthers = (await countSeatsUsed(tx, input.workspaceId, plan, now)) - (usesSeat(target, plan) ? 1 : 0);
    const seat = checkSeat(input.role, plan, usedByOthers);
    if (seat !== "ok") throw new DomainError(seat);

    await tx
      .update(workspaceMembers)
      .set({ role: input.role })
      .where(and(eq(workspaceMembers.workspaceId, input.workspaceId), eq(workspaceMembers.userId, input.userId)));
    await writeAudit(tx, {
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      actorType: "user",
      action: "member.role_changed",
      targetType: "user",
      targetId: input.userId,
      metadata: { from: target, to: input.role },
    });
  });
}

export async function removeMember(db: DbOrTx, input: { actorUserId: string; workspaceId: string; userId: string }): Promise<void> {
  await db.transaction(async (tx) => {
    await lockWorkspace(tx, input.workspaceId);
    const actor = await getMemberRole(tx, input.workspaceId, input.actorUserId);
    if (!actor) throw new DomainError("forbidden");
    const target = await getMemberRole(tx, input.workspaceId, input.userId);
    if (!target) throw new DomainError("not_found");
    const decision = checkMemberChange(actor, target, null);
    if (decision !== "ok") throw new DomainError(decision);
    if (target === "owner" && (await ownerCount(tx, input.workspaceId)) <= 1) throw new DomainError("last_owner");
    await tx.delete(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, input.workspaceId), eq(workspaceMembers.userId, input.userId)));
    await writeAudit(tx, {
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      actorType: "user",
      action: "member.removed",
      targetType: "user",
      targetId: input.userId,
      metadata: { role: target },
    });
  });
}
```

- [ ] **Step 3: Verify and commit**

```bash
pnpm --filter @svp/db test && (cd packages/db && npx tsc --noEmit)
git add packages/db && git commit -m "feat(db): change member roles and remove members with owner and seat checks"
```

---

### Task 7: Database services — find a user, record an MFA reset

**Files:** Modify `packages/db/src/accounts/service.ts`; create `packages/db/src/accounts/service.test.ts`

- [ ] **Step 1: Failing tests** `packages/db/src/accounts/service.test.ts`

```ts
import { DomainError } from "@svp/core";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanup, close, createTestUser, db } from "../../test/helpers";
import { auditLog } from "../audit/schema";
import { platformAdmins } from "./schema";
import { findUserByEmail, recordMfaReset } from "./service";

let admin: string, user: string;

beforeAll(async () => {
  admin = await createTestUser();
  user = await createTestUser();
  await db.insert(platformAdmins).values({ userId: admin });
});

afterAll(async () => {
  await db.delete(platformAdmins).where(eq(platformAdmins.userId, admin));
  await cleanup();
  await close();
});

describe("findUserByEmail()", () => {
  it("finds a user by email, ignoring case and spaces", async () => {
    expect(await findUserByEmail(db, ` TEST-${user}@EXAMPLE.test `)).toEqual({ id: user, email: `test-${user}@example.test` });
    expect(await findUserByEmail(db, "nobody@example.test")).toBeNull();
  });
});

describe("recordMfaReset()", () => {
  it("audits the reset for platform admins only", async () => {
    await expect(recordMfaReset(db, { adminUserId: user, userId: admin, factorCount: 1 })).rejects.toBeInstanceOf(DomainError);
    await recordMfaReset(db, { adminUserId: admin, userId: user, factorCount: 2 });
    const [row] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "user.mfa_reset"), eq(auditLog.targetId, user)));
    expect(row).toMatchObject({ actorUserId: admin, actorType: "platform_admin", metadata: { factorCount: 2 } });
    await db.delete(auditLog).where(eq(auditLog.targetId, user));
  });
});
```

Run → FAIL.

- [ ] **Step 2: Implement.** Replace `packages/db/src/accounts/service.ts` with:

```ts
import { DomainError } from "@svp/core";
import { eq, sql } from "drizzle-orm";
import { writeAudit } from "../audit/service";
import type { DbOrTx } from "../client";
import { platformAdmins } from "./schema";

export async function isPlatformAdmin(db: DbOrTx, userId: string): Promise<boolean> {
  const [row] = await db.select().from(platformAdmins).where(eq(platformAdmins.userId, userId)).limit(1);
  return Boolean(row);
}

/** Trusted read of Supabase Auth users (platform admin tools only). */
export async function findUserByEmail(db: DbOrTx, email: string): Promise<{ id: string; email: string } | null> {
  const rows = await db.execute<{ id: string; email: string }>(
    sql`select id, email from auth.users where lower(email) = ${email.trim().toLowerCase()} limit 1`,
  );
  return rows[0] ?? null;
}

/** The factors are deleted through the Supabase Auth Admin API by the caller; this records who did it. */
export async function recordMfaReset(db: DbOrTx, input: { adminUserId: string; userId: string; factorCount: number }): Promise<void> {
  if (!(await isPlatformAdmin(db, input.adminUserId))) throw new DomainError("forbidden");
  await writeAudit(db, {
    workspaceId: null,
    actorUserId: input.adminUserId,
    actorType: "platform_admin",
    action: "user.mfa_reset",
    targetType: "user",
    targetId: input.userId,
    metadata: { factorCount: input.factorCount },
  });
}
```

Note: the `audit` → `accounts` import direction is new; `audit/service.ts` imports nothing from `accounts`, so there is no cycle. `access-codes/service.ts` already imports `isPlatformAdmin` from here.

- [ ] **Step 3: Verify and commit**

```bash
pnpm --filter @svp/db test && (cd packages/db && npx tsc --noEmit)
git add packages/db && git commit -m "feat(db): find users by email and audit MFA resets"
```

---
### Task 8: Server-only Supabase secret key and Auth Admin client

The MFA reset uses the Supabase Auth Admin API, which needs the project's **secret key**. It is server-only: never prefix it with `NEXT_PUBLIC_`.

**Files:** Modify `apps/web/src/server/env.ts`, `apps/web/test/env.test.ts`, `apps/web/test/health.test.ts`, `.env.example`, `.github/workflows/ci.yml`; create `apps/web/src/server/supabase-admin.ts`

- [ ] **Step 1: Failing test.** In `apps/web/test/env.test.ts`, add `SUPABASE_SECRET_KEY: "sb_secret_x",` to the `valid` object, and add this test inside the `describe`:

```ts
  it("requires the server-only Supabase secret key", () => {
    expect(() => parseServerEnv({ ...valid, SUPABASE_SECRET_KEY: undefined })).toThrow(/SUPABASE_SECRET_KEY/);
  });
```

Run `pnpm --filter @svp/web test` → FAIL.

- [ ] **Step 2: Implement.** In `apps/web/src/server/env.ts`, add to the schema object (after `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`):

```ts
  // Server-only (Auth Admin API). Never expose with a NEXT_PUBLIC_ prefix.
  SUPABASE_SECRET_KEY: z.string().min(1),
```

and add the accessor at the end of the file:

```ts
export const supabaseSecretKey = () => serverEnv().SUPABASE_SECRET_KEY;
```

Create `apps/web/src/server/supabase-admin.ts`:

```ts
import { createClient } from "@supabase/supabase-js";
import { supabaseSecretKey, supabaseUrl } from "./env";

/** Supabase Auth Admin API (full access). Call only after requirePlatformAdmin(); never import from client code. */
export function createSupabaseAdminClient() {
  return createClient(supabaseUrl(), supabaseSecretKey(), { auth: { autoRefreshToken: false, persistSession: false } });
}
```

In `apps/web/test/health.test.ts`, after the `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` line add:
`process.env.SUPABASE_SECRET_KEY ??= "test-secret-key";`

- [ ] **Step 3: Environment files.** Append to `.env.example`:

```bash
# Supabase secret key: server only (platform-admin MFA reset). Never NEXT_PUBLIC_.
SUPABASE_SECRET_KEY=
```

Add the local value to both local env files:

```bash
printf 'SUPABASE_SECRET_KEY=%s\n' "$(supabase status -o env | sed -n 's/^SECRET_KEY="\(.*\)"/\1/p')" | tee -a .env.local >> apps/web/.env.local
grep -c '^SUPABASE_SECRET_KEY=sb_secret_' apps/web/.env.local   # expect 1
```

In `.github/workflows/ci.yml`, in the "Export local Supabase keys for the web app" step, add:

```yaml
          echo "SUPABASE_SECRET_KEY=$SECRET_KEY" >> "$GITHUB_ENV"
```

- [ ] **Step 4: Verify and commit**

```bash
pnpm --filter @svp/web test && pnpm --filter @svp/web typecheck && pnpm --filter @svp/web lint
git add .env.example .github apps/web && git commit -m "feat(web): server-only Supabase secret key and Auth Admin client"
```

---

### Task 9: Current workspace from a cookie, and a workspace switcher

**Files:** Modify `apps/web/src/server/workspace.ts`, `apps/web/src/app/app/layout.tsx`, `apps/web/src/components/shell/sidebar-nav.tsx`; create `apps/web/src/app/app/workspaces/{page.tsx,actions.ts}`

- [ ] **Step 1: Server helper.** Replace `apps/web/src/server/workspace.ts` with:

```ts
import { asUser, listUserWorkspaces, type UserWorkspace } from "@svp/db";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "./db";
import type { Session } from "./session";
import { COOKIE_OPTIONS } from "./supabase";

export type CurrentWorkspace = UserWorkspace;

const WORKSPACE_COOKIE = "svp_workspace";

/** The user's workspaces, oldest membership first. Read through RLS. */
export const listMyWorkspaces = cache(
  async (session: Session): Promise<UserWorkspace[]> =>
    asUser(getDb(), { sub: session.userId }, (tx) => listUserWorkspaces(tx, session.userId)),
);

/** The workspace picked in the switcher (cookie), re-checked against memberships on every request; otherwise the oldest. */
export const getCurrentWorkspace = cache(async (session: Session): Promise<CurrentWorkspace | null> => {
  const mine = await listMyWorkspaces(session);
  const chosen = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  return mine.find((w) => w.id === chosen) ?? mine[0] ?? null;
});

/** Call only after checking the user belongs to `workspaceId`. */
export async function rememberWorkspace(workspaceId: string): Promise<void> {
  (await cookies()).set(WORKSPACE_COOKIE, workspaceId, { ...COOKIE_OPTIONS, maxAge: 60 * 60 * 24 * 365 });
}

/** For pages: Next renders a page in parallel with its layout, so the layout's guard is not enough on its own. */
export async function requireWorkspace(session: Session): Promise<CurrentWorkspace> {
  const workspace = await getCurrentWorkspace(session);
  if (!workspace) redirect("/onboarding");
  return workspace;
}
```

- [ ] **Step 2: Switcher.** `apps/web/src/app/app/workspaces/actions.ts`:

```ts
"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSession } from "@/server/session";
import { listMyWorkspaces, rememberWorkspace } from "@/server/workspace";

export async function switchWorkspaceAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  const id = z.uuid().safeParse(formData.get("workspaceId"));
  if (id.success && (await listMyWorkspaces(session)).some((w) => w.id === id.data)) await rememberWorkspace(id.data);
  redirect("/app");
}
```

`apps/web/src/app/app/workspaces/page.tsx`:

```tsx
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/sheet";
import { StatusTag } from "@/components/ui/status-tag";
import { capitalize } from "@/lib/format";
import { requireSession } from "@/server/session";
import { getCurrentWorkspace, listMyWorkspaces } from "@/server/workspace";
import { switchWorkspaceAction } from "./actions";

export default async function WorkspacesPage() {
  const session = await requireSession();
  const [mine, current] = await Promise.all([listMyWorkspaces(session), getCurrentWorkspace(session)]);
  return (
    <>
      <PageHeader title="Your workspaces">Switch between the workspaces you belong to.</PageHeader>
      <ul className="flex flex-col rounded-md border border-rule bg-surface">
        {mine.map((w) => (
          <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-4 last:border-0">
            <div className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{w.name}</span>
              <span className="text-sm text-muted">{capitalize(w.role)}</span>
            </div>
            {w.id === current?.id ? (
              <StatusTag tone="neutral" mark="check">Current</StatusTag>
            ) : (
              <form action={switchWorkspaceAction}>
                <input type="hidden" name="workspaceId" value={w.id} />
                <Button type="submit" intent="secondary" size="sm" aria-label={`Open ${w.name}`}>Open</Button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
```

- [ ] **Step 3: Icons.** In `apps/web/src/components/shell/sidebar-nav.tsx`, replace the lucide import and `ICONS` with:

```tsx
import { CreditCard, KeyRound, LayoutGrid, ShieldCheck, Undo2, UserCog, Users, type LucideIcon } from "lucide-react";
```
```tsx
const ICONS = {
  projects: LayoutGrid,
  plans: CreditCard,
  members: Users,
  security: ShieldCheck,
  codes: KeyRound,
  users: UserCog,
  back: Undo2,
} satisfies Record<string, LucideIcon>;
```

- [ ] **Step 4: App layout.** Replace `apps/web/src/app/app/layout.tsx` with:

```tsx
import { can } from "@svp/core";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell, SignOutButton } from "@/components/shell/app-shell";
import type { NavItem } from "@/components/shell/sidebar-nav";
import { requireSession } from "@/server/session";
import { getCurrentWorkspace, listMyWorkspaces } from "@/server/workspace";

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const session = await requireSession();
  const [workspace, mine] = await Promise.all([getCurrentWorkspace(session), listMyWorkspaces(session)]);
  if (!workspace) redirect("/onboarding");
  const nav: NavItem[] = [
    { href: "/app", label: "Projects", icon: "projects", exact: true },
    { href: "/app/plans", label: "Plans", icon: "plans" },
    // Hidden for roles that can't manage members; the page re-checks on the server.
    ...(can(workspace.role, "members.manage") ? [{ href: "/app/settings/members", label: "Members", icon: "members" } as const] : []),
    { href: "/app/settings/security", label: "Security", icon: "security" },
  ];
  return (
    <AppShell
      navLabel="Main"
      context={
        <div className="flex min-w-0 flex-col">
          <span className="text-xs text-muted">Workspace</span>
          <span className="truncate text-sm font-semibold">{workspace.name}</span>
          {mine.length > 1 && (
            <Link href="/app/workspaces" className="w-fit text-xs text-accent underline hover:text-accent-hover">Switch workspace</Link>
          )}
        </div>
      }
      nav={nav}
      footer={<SignOutButton />}
    >
      {children}
    </AppShell>
  );
}
```

- [ ] **Step 5: Verify and commit**

```bash
pnpm --filter @svp/web typecheck && pnpm --filter @svp/web lint && pnpm --filter @svp/web e2e
git add apps/web && git commit -m "feat(web): remember the current workspace and switch between workspaces"
```
Expected: existing e2e tests still pass (one workspace per user: no switch link, Members link for owners).

---

### Task 10: Helpers — masked email and the app's origin

**Files:** Modify `apps/web/src/lib/format.ts`, `apps/web/src/server/request.ts`; create `apps/web/test/format.test.ts`

- [ ] **Step 1: Failing test** `apps/web/test/format.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { maskEmail } from "@/lib/format";

describe("maskEmail()", () => {
  it("keeps the domain and the first two characters", () => {
    expect(maskEmail("jordan@agency.com")).toBe("jo•••@agency.com");
    expect(maskEmail("a@b.co")).toBe("a•••@b.co");
  });
  it("hides anything that isn't an email", () => {
    expect(maskEmail("nope")).toBe("•••");
  });
});
```

Run → FAIL.

- [ ] **Step 2: Implement.** Append to `apps/web/src/lib/format.ts`:

```ts
/** "jordan@agency.com" → "jo•••@agency.com": enough to recognize, not enough to harvest. */
export function maskEmail(email: string): string {
  const at = email.indexOf("@");
  if (at < 1) return "•••";
  return `${email.slice(0, Math.min(2, at))}•••${email.slice(at)}`;
}
```

Append to `apps/web/src/server/request.ts`:

```ts
/** This deployment's origin, for links shown to the signed-in user (e.g. invite links). */
export async function appOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const local = host.startsWith("localhost") || host.startsWith("127.0.0.1");
  const proto = h.get("x-forwarded-proto") ?? (local ? "http" : "https");
  return `${proto}://${host}`;
}
```

- [ ] **Step 3: Verify and commit**

```bash
pnpm --filter @svp/web test && pnpm --filter @svp/web typecheck
git add apps/web && git commit -m "feat(web): masked emails and app origin helpers"
```

---

### Task 11: Shared UI — confirm dialog and one-time secret dialog

Two patterns from the admin codes page become shared components (DESIGN.md: Confirm Dialog; the one-time code dialog). The admin codes page switches to them with the same accessible names, so `e2e/admin.spec.ts` keeps passing unchanged.

**Files:** Create `apps/web/src/components/ui/confirm-action.tsx`, `apps/web/src/components/ui/one-time-secret-dialog.tsx`; modify `apps/web/src/app/admin/codes/{page.tsx,actions.ts,create-code-form.tsx}`; delete `apps/web/src/app/admin/codes/revoke-button.tsx`

- [ ] **Step 1: Confirm dialog** `apps/web/src/components/ui/confirm-action.tsx`

```tsx
"use client";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { Button, buttonVariants } from "./button";

export type ConfirmResult = { error?: string };

/**
 * For irreversible actions: asks first, names the object, reports the result.
 * `action` is usually a server action bound to an ID; bound IDs are client-visible, so the action re-checks everything.
 */
export function ConfirmAction({
  trigger,
  triggerLabel,
  title,
  description,
  confirmLabel,
  action,
  successMessage,
  onSuccess,
}: {
  trigger: string;
  triggerLabel?: string;
  title: ReactNode;
  description: ReactNode;
  confirmLabel: string;
  action: () => Promise<ConfirmResult>;
  successMessage: string;
  onSuccess?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function confirm() {
    startTransition(async () => {
      const result = await action();
      if (result.error) {
        toast.error(result.error);
        return;
      }
      setOpen(false);
      toast.success(successMessage);
      onSuccess?.();
    });
  }

  return (
    <AlertDialog.Root open={open} onOpenChange={setOpen}>
      <AlertDialog.Trigger className={cn(buttonVariants({ intent: "secondary", size: "sm" }))} aria-label={triggerLabel}>
        {trigger}
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 bg-ink/30 transition-opacity duration-200 ease-[var(--ease-out-expo)] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <AlertDialog.Popup className="fixed top-1/2 left-1/2 flex w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-md border border-rule bg-surface shadow-[0_12px_40px_-12px_oklch(0.235_0.02_255/0.35)] transition-[opacity,transform] duration-200 ease-[var(--ease-out-expo)] data-[ending-style]:opacity-0 data-[starting-style]:translate-y-[calc(-50%+6px)] data-[starting-style]:opacity-0">
          <div className="flex flex-col gap-1.5 px-6 pt-6 pb-4">
            <AlertDialog.Title className="text-lg font-semibold">{title}</AlertDialog.Title>
            <AlertDialog.Description className="text-sm text-muted">{description}</AlertDialog.Description>
          </div>
          <div className="flex justify-end gap-2 border-t border-rule px-6 py-4">
            <AlertDialog.Close className={cn(buttonVariants({ intent: "secondary" }))}>Cancel</AlertDialog.Close>
            <Button intent="danger" disabled={pending} onClick={confirm}>{pending ? "Working…" : confirmLabel}</Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
```

- [ ] **Step 2: One-time secret dialog** `apps/web/src/components/ui/one-time-secret-dialog.tsx`

```tsx
"use client";
import { Dialog } from "@base-ui/react/dialog";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { Button, buttonVariants } from "./button";

/** Shows a secret (access code, invite link) exactly once, with a copy button. */
export function OneTimeSecretDialog({
  open,
  onDismiss,
  title,
  description,
  value,
  testId,
  copyLabel = "Copy",
  copiedMessage = "Copied",
}: {
  open: boolean;
  onDismiss: () => void;
  title: string;
  description: string;
  value: string;
  testId: string;
  copyLabel?: string;
  copiedMessage?: string;
}) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(copiedMessage);
    } catch {
      toast.error("Copy failed. Select the text and copy it manually.");
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onDismiss(); }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 bg-ink/30 transition-opacity duration-200 ease-[var(--ease-out-expo)] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 flex w-[min(30rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-md border border-rule bg-surface shadow-[0_12px_40px_-12px_oklch(0.235_0.02_255/0.35)] transition-[opacity,transform] duration-200 ease-[var(--ease-out-expo)] data-[ending-style]:opacity-0 data-[starting-style]:translate-y-[calc(-50%+6px)] data-[starting-style]:opacity-0">
          <div className="flex flex-col gap-1.5 border-b border-rule px-6 pt-6 pb-4">
            <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
            <Dialog.Description className="text-sm text-muted">{description}</Dialog.Description>
          </div>
          <div className="px-6 py-5">
            <code data-testid={testId} className="block rounded-md border border-dashed border-rule-strong bg-sunken px-3 py-4 text-center font-mono text-[13px] font-medium break-words select-all sm:text-[15px] sm:tracking-wide">
              {value}
            </code>
          </div>
          <div className="flex justify-end gap-2 border-t border-rule px-6 py-4">
            <Button intent="secondary" onClick={copy}><Copy aria-hidden className="size-4" strokeWidth={1.75} />{copyLabel}</Button>
            <Dialog.Close className={cn(buttonVariants())}>Done</Dialog.Close>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
```

- [ ] **Step 3: Admin codes uses them.**
  - In `apps/web/src/app/admin/codes/create-code-form.tsx`: remove the `copy()` function and the whole `<Dialog.Root>…</Dialog.Root>` block, remove the now-unused imports (`Dialog`, `Copy`, `toast`, `buttonVariants`, `cn`), import `OneTimeSecretDialog` from `@/components/ui/one-time-secret-dialog`, and render after the `</form>`:

```tsx
      <OneTimeSecretDialog
        open={open}
        onDismiss={() => setDismissed(state.code ?? null)}
        title="Access code created"
        description="Copy it now. For security, it won't be shown again."
        value={state.code ?? ""}
        testId="new-code"
        copiedMessage="Code copied"
      />
```

  - In `apps/web/src/app/admin/codes/actions.ts`, replace `revokeCodeAction` with:

```ts
/** Bound to a code ID in the page; the ID is client-visible, so it is validated and the admin re-checked. */
export async function revokeCodeAction(codeId: string): Promise<{ error?: string }> {
  const admin = await requirePlatformAdmin();
  const id = z.uuid().safeParse(codeId);
  if (!id.success) return { error: "That code no longer exists." };
  try {
    await revokeAccessCode(getDb(), { adminUserId: admin.userId, codeId: id.data });
  } catch (e) {
    if (e instanceof DomainError) return { error: "That code no longer exists." };
    throw e;
  }
  revalidatePath("/admin/codes");
  return {};
}
```

  - In `apps/web/src/app/admin/codes/page.tsx`: replace `import { RevokeButton } from "./revoke-button";` with `import { ConfirmAction } from "@/components/ui/confirm-action";` and `import { revokeCodeAction } from "./actions";`, and replace the `RevokeButton` element with:

```tsx
                    {c.status === "Active" && (
                      <ConfirmAction
                        trigger="Revoke"
                        triggerLabel={`Revoke ${c.codeHint}`}
                        title={<>Revoke <span className="font-mono text-base">{c.codeHint}</span>?</>}
                        description={
                          <>
                            {c.note ? <>Issued for <span className="font-medium text-ink">{c.note}</span>. </> : null}
                            Nobody can redeem it after this. Workspaces that already redeemed it keep their plan. This can&apos;t be undone.
                          </>
                        }
                        confirmLabel="Revoke code"
                        action={revokeCodeAction.bind(null, c.id)}
                        successMessage={`${c.codeHint} revoked`}
                      />
                    )}
```

  - Delete the old component: `git rm apps/web/src/app/admin/codes/revoke-button.tsx`

- [ ] **Step 4: Verify and commit**

```bash
pnpm --filter @svp/web typecheck && pnpm --filter @svp/web lint && pnpm --filter @svp/web e2e
git add apps/web && git commit -m "refactor(web): shared confirm and one-time secret dialogs"
```
Expected: all e2e tests PASS (admin journey unchanged).

---
### Task 12: Members page — seats, invite by link, change roles, remove, revoke invites

**Files:** Create `apps/web/src/app/app/settings/members/{page.tsx,actions.ts,messages.ts,invite-form.tsx,member-role-form.tsx}`, `apps/web/test/member-messages.test.ts`

- [ ] **Step 1: Failing test** `apps/web/test/member-messages.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { memberErrorMessage } from "@/app/app/settings/members/messages";
import { inviteErrorMessage } from "@/app/invite/[token]/messages";

const plain = (msg: string) => {
  expect(msg).not.toMatch(/_/);
  expect(msg.length).toBeGreaterThan(10);
};

describe("member and invite messages", () => {
  it("map every service error code to plain language", () => {
    for (const code of ["forbidden", "owner_only", "last_owner", "no_seats", "role_not_in_plan", "already_member", "already_invited", "invalid_role", "not_found"]) {
      plain(memberErrorMessage(code));
    }
    for (const code of ["invalid_invite", "invite_used", "invite_expired", "wrong_email"]) plain(inviteErrorMessage(code));
  });
  it("fall back for unknown codes", () => {
    expect(memberErrorMessage("weird")).toBe("Something went wrong. Try again.");
    expect(inviteErrorMessage("weird")).toBe("Something went wrong. Try again.");
  });
});
```

Run → FAIL (both message modules are missing; Step 2 creates them, including the invite one used in Task 13).

- [ ] **Step 2: Messages.** `apps/web/src/app/app/settings/members/messages.ts`:

```ts
const MESSAGES: Record<string, string> = {
  forbidden: "You don't have permission to manage members.",
  owner_only: "Only an owner can change or remove an owner.",
  last_owner: "A workspace needs at least one owner.",
  no_seats: "No seats left on your plan. Upgrade on the Plans page for more seats.",
  role_not_in_plan: "Admin and Editor roles come with the Pro and Agency plans.",
  already_member: "That person is already a member of this workspace.",
  already_invited: "That email already has a pending invite. Revoke it to create a new one.",
  invalid_role: "Choose Admin, Editor, or Viewer.",
  not_found: "That member or invite no longer exists.",
};

export const memberErrorMessage = (code: string) => MESSAGES[code] ?? "Something went wrong. Try again.";
```

`apps/web/src/app/invite/[token]/messages.ts`:

```ts
const MESSAGES: Record<string, string> = {
  invalid_invite: "This invite link isn't valid. It may have been revoked.",
  invite_used: "This invite has already been used.",
  invite_expired: "This invite has expired. Ask for a new one.",
  wrong_email: "This invite is for a different email address.",
};

export const inviteErrorMessage = (code: string) => MESSAGES[code] ?? "Something went wrong. Try again.";
```

- [ ] **Step 3: Actions** `apps/web/src/app/app/settings/members/actions.ts`

```ts
"use server";
import { DomainError } from "@svp/core";
import { changeMemberRole, consumeRateLimit, createInvitation, removeMember, revokeInvitation } from "@svp/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/server/db";
import { appOrigin } from "@/server/request";
import { requireSession } from "@/server/session";
import { requireWorkspace } from "@/server/workspace";
import { memberErrorMessage } from "./messages";

const PATH = "/app/settings/members";
const roleSchema = z.enum(["admin", "editor", "viewer"]);

/** The current workspace comes from the session and cookie, never from form data. Services check the role. */
async function context() {
  const session = await requireSession();
  const workspace = await requireWorkspace(session);
  return { session, workspace };
}

function domainMessage(e: unknown): string {
  if (e instanceof DomainError) return memberErrorMessage(e.code);
  throw e;
}

export type InviteState = { status: "idle" | "created" | "error"; link?: string; message?: string };

export async function inviteMemberAction(_prev: InviteState, formData: FormData): Promise<InviteState> {
  const { session, workspace } = await context();
  const parsed = z
    .object({ email: z.email().max(254), role: roleSchema })
    .safeParse({ email: String(formData.get("email") ?? "").trim().toLowerCase(), role: formData.get("role") });
  if (!parsed.success) return { status: "error", message: "Enter a valid email address and choose a role." };
  const limit = await consumeRateLimit(getDb(), { key: `invite:user:${session.userId}`, limit: 20, windowSeconds: 3600 });
  if (!limit.allowed) return { status: "error", message: "Too many invites. Try again in an hour." };
  try {
    const { token } = await createInvitation(getDb(), { actorUserId: session.userId, workspaceId: workspace.id, ...parsed.data });
    revalidatePath(PATH);
    return { status: "created", link: `${await appOrigin()}/invite/${token}` };
  } catch (e) {
    return { status: "error", message: domainMessage(e) };
  }
}

export type RoleState = { status: "idle" | "saved" | "error"; message?: string };

export async function changeRoleAction(_prev: RoleState, formData: FormData): Promise<RoleState> {
  const { session, workspace } = await context();
  const parsed = z.object({ userId: z.uuid(), role: roleSchema }).safeParse({ userId: formData.get("userId"), role: formData.get("role") });
  if (!parsed.success) return { status: "error", message: memberErrorMessage("invalid_role") };
  try {
    await changeMemberRole(getDb(), { actorUserId: session.userId, workspaceId: workspace.id, ...parsed.data });
  } catch (e) {
    return { status: "error", message: domainMessage(e) };
  }
  revalidatePath(PATH);
  return { status: "saved", message: "Role updated." };
}

/** Bound to a user ID in the page. The ID is client-visible, so the service re-checks role and membership. */
export async function removeMemberAction(userId: string): Promise<{ error?: string }> {
  const { session, workspace } = await context();
  const id = z.uuid().safeParse(userId);
  if (!id.success) return { error: memberErrorMessage("not_found") };
  try {
    await removeMember(getDb(), { actorUserId: session.userId, workspaceId: workspace.id, userId: id.data });
  } catch (e) {
    return { error: domainMessage(e) };
  }
  revalidatePath(PATH);
  return {};
}

export async function revokeInvitationAction(invitationId: string): Promise<{ error?: string }> {
  const { session, workspace } = await context();
  const id = z.uuid().safeParse(invitationId);
  if (!id.success) return { error: memberErrorMessage("not_found") };
  try {
    await revokeInvitation(getDb(), { actorUserId: session.userId, workspaceId: workspace.id, invitationId: id.data });
  } catch (e) {
    return { error: domainMessage(e) };
  }
  revalidatePath(PATH);
  return {};
}
```

- [ ] **Step 4: Invite form** `apps/web/src/app/app/settings/members/invite-form.tsx`

```tsx
"use client";
import type { InviteRole } from "@svp/core";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { OneTimeSecretDialog } from "@/components/ui/one-time-secret-dialog";
import { capitalize } from "@/lib/format";
import { inviteMemberAction, type InviteState } from "./actions";

export function InviteForm({ roles }: { roles: readonly InviteRole[] }) {
  const [state, action, pending] = useActionState<InviteState, FormData>(inviteMemberAction, { status: "idle" });
  // Open while the newest link hasn't been dismissed; every link is unique.
  const [dismissed, setDismissed] = useState<string | null>(null);
  const open = state.status === "created" && state.link !== dismissed;

  return (
    <>
      <form action={action} className="grid gap-x-5 gap-y-4 sm:grid-cols-[1fr_11rem_auto] sm:items-start">
        <Field id="invite-email" name="email" type="email" label="Email" placeholder="name@agency.com" autoComplete="off" required />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="invite-role" className="text-[13px] font-medium">Role</label>
          <select id="invite-role" name="role" defaultValue={roles.includes("editor") ? "editor" : "viewer"} className={inputClass}>
            {roles.map((r) => (
              <option key={r} value={r}>{capitalize(r)}</option>
            ))}
          </select>
        </div>
        <Button type="submit" disabled={pending} className="sm:mt-[26px]">{pending ? "Creating…" : "Create invite link"}</Button>
        <div className="flex flex-col gap-1 sm:col-span-3">
          <FormMessage>{state.status === "error" ? state.message : undefined}</FormMessage>
          {!roles.includes("editor") && <p className="text-xs text-muted">Admin and Editor roles come with the Pro and Agency plans.</p>}
        </div>
      </form>
      <OneTimeSecretDialog
        open={open}
        onDismiss={() => setDismissed(state.link ?? null)}
        title="Invite link created"
        description="Send this link to the person you invited. It works once, only for that email address, for 7 days. For security, it won't be shown again."
        value={state.link ?? ""}
        testId="invite-link"
        copyLabel="Copy link"
        copiedMessage="Link copied"
      />
    </>
  );
}
```

- [ ] **Step 5: Role form** `apps/web/src/app/app/settings/members/member-role-form.tsx`

```tsx
"use client";
import type { InviteRole } from "@svp/core";
import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { capitalize } from "@/lib/format";
import { changeRoleAction, type RoleState } from "./actions";

export function MemberRoleForm({ userId, role, roles, who }: { userId: string; role: InviteRole; roles: readonly InviteRole[]; who: string }) {
  const [state, action, pending] = useActionState<RoleState, FormData>(changeRoleAction, { status: "idle" });
  useEffect(() => {
    if (state.status === "saved") toast.success(`${who}: ${state.message}`);
    if (state.status === "error" && state.message) toast.error(state.message);
  }, [state, who]);
  // Keep the current role selectable even if the plan no longer offers it (after a downgrade).
  const options = roles.includes(role) ? roles : [role, ...roles];
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="userId" value={userId} />
      <label htmlFor={`role-${userId}`} className="sr-only">Role for {who}</label>
      <select id={`role-${userId}`} name="role" defaultValue={role} className={cn(inputClass, "h-8 w-28 text-[13px]")}>
        {options.map((r) => (
          <option key={r} value={r}>{capitalize(r)}</option>
        ))}
      </select>
      <Button type="submit" intent="secondary" size="sm" disabled={pending} aria-label={`Save role for ${who}`}>Save</Button>
    </form>
  );
}
```

- [ ] **Step 6: Page** `apps/web/src/app/app/settings/members/page.tsx`

```tsx
import { can, checkMemberChange, INVITE_ROLES, seatPlanOf } from "@svp/core";
import { countSeatsUsed, getWorkspacePlan, listMembers, listPendingInvitations } from "@svp/db";
import { notFound } from "next/navigation";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { PageHeader, Sheet } from "@/components/ui/sheet";
import { capitalize, formatDate } from "@/lib/format";
import { getDb } from "@/server/db";
import { requireSession } from "@/server/session";
import { requireWorkspace } from "@/server/workspace";
import { removeMemberAction, revokeInvitationAction } from "./actions";
import { InviteForm } from "./invite-form";
import { MemberRoleForm } from "./member-role-form";

const th = "px-4 py-3 text-left text-xs font-medium text-muted";

export default async function MembersPage() {
  const session = await requireSession();
  const workspace = await requireWorkspace(session);
  if (!can(workspace.role, "members.manage")) notFound();

  const db = getDb();
  const plan = await getWorkspacePlan(db, workspace.id);
  const seatPlan = seatPlanOf(plan);
  const [members, invites, seatsUsed] = await Promise.all([
    listMembers(db, workspace.id),
    listPendingInvitations(db, workspace.id),
    countSeatsUsed(db, workspace.id, seatPlan),
  ]);
  const roles = INVITE_ROLES.filter((r) => r === "viewer" || seatPlan.rolesAndApprovals);

  return (
    <>
      <PageHeader title="Members">
        {plan.name} plan · <span className="tabular-nums">{seatsUsed} of {seatPlan.seats}</span> seats used
        {seatPlan.viewerSeats ? " · Viewers are free" : ""}
      </PageHeader>

      <Sheet title="Invite someone" titleId="invite-heading"><InviteForm roles={roles} /></Sheet>

      <section aria-labelledby="members-heading" className="flex flex-col gap-3">
        <h2 id="members-heading" className="text-[15px] font-semibold">People</h2>
        <div className="relative overflow-x-auto rounded-md border border-rule bg-surface">
          <table className="w-full min-w-[640px] text-sm">
            <caption className="sr-only">Workspace members</caption>
            <thead className="border-b border-rule bg-sunken/60">
              <tr>
                <th scope="col" className={th}>Person</th>
                <th scope="col" className={th}>Role</th>
                <th scope="col" className={th}>Joined</th>
                <th scope="col" className={th}><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => {
                const who = m.fullName ?? m.email ?? "Member";
                const self = m.userId === session.userId;
                // Owners aren't edited here in v1 (no ownership transfer); everyone else follows checkMemberChange.
                const editable = m.role !== "owner" && checkMemberChange(workspace.role, m.role, null) === "ok";
                return (
                  <tr key={m.userId} className="border-b border-rule last:border-0">
                    <td className="px-4 py-3">
                      <div className="flex flex-col">
                        <span className="font-medium">{who}{self ? " (you)" : ""}</span>
                        {m.fullName && m.email && <span className="text-muted">{m.email}</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {editable && m.role !== "owner" ? <MemberRoleForm userId={m.userId} role={m.role} roles={roles} who={who} /> : capitalize(m.role)}
                    </td>
                    <td className="px-4 py-3 tabular-nums">{formatDate(m.joinedAt)}</td>
                    <td className="px-4 py-2 text-right">
                      {editable && (
                        <ConfirmAction
                          trigger="Remove"
                          triggerLabel={`Remove ${who}`}
                          title={`Remove ${who}?`}
                          description={
                            self
                              ? "You'll lose access to this workspace right away."
                              : "They lose access to this workspace right away. You can invite them again later."
                          }
                          confirmLabel="Remove member"
                          action={removeMemberAction.bind(null, m.userId)}
                          successMessage={`${who} removed`}
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {invites.length > 0 && (
        <section aria-labelledby="invites-heading" className="flex flex-col gap-3">
          <h2 id="invites-heading" className="text-[15px] font-semibold">Pending invites</h2>
          <div className="relative overflow-x-auto rounded-md border border-rule bg-surface">
            <table className="w-full min-w-[560px] text-sm">
              <caption className="sr-only">Pending invites</caption>
              <thead className="border-b border-rule bg-sunken/60">
                <tr>
                  <th scope="col" className={th}>Email</th>
                  <th scope="col" className={th}>Role</th>
                  <th scope="col" className={th}>Expires</th>
                  <th scope="col" className={th}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {invites.map((i) => (
                  <tr key={i.id} className="border-b border-rule last:border-0">
                    <td className="px-4 py-3">{i.email}</td>
                    <td className="px-4 py-3">{capitalize(i.role)}</td>
                    <td className="px-4 py-3 tabular-nums">{formatDate(i.expiresAt)}</td>
                    <td className="px-4 py-2 text-right">
                      <ConfirmAction
                        trigger="Revoke"
                        triggerLabel={`Revoke invite for ${i.email}`}
                        title={`Revoke the invite for ${i.email}?`}
                        description="The link stops working right away and the seat is freed."
                        confirmLabel="Revoke invite"
                        action={revokeInvitationAction.bind(null, i.id)}
                        successMessage="Invite revoked"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
```

Note: `m.role` is narrowed to non-owner inside `editable`, so `MemberRoleForm` receives an `InviteRole`. If TypeScript does not narrow through the `editable` boolean, keep the explicit `m.role !== "owner"` check in the JSX condition as written.

- [ ] **Step 7: Verify and commit**

```bash
pnpm --filter @svp/web test && pnpm --filter @svp/web typecheck && pnpm --filter @svp/web lint
git add apps/web && git commit -m "feat(web): members page with seats, invite links, role changes, and removal"
```

---

### Task 13: Accept an invitation

**Files:** Create `apps/web/src/app/invite/[token]/{page.tsx,actions.ts,accept-form.tsx}` (`messages.ts` exists from Task 12)

- [ ] **Step 1: Action** `apps/web/src/app/invite/[token]/actions.ts`

```ts
"use server";
import { DomainError } from "@svp/core";
import { acceptInvitation, consumeRateLimit } from "@svp/db";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/server/db";
import { requireSession } from "@/server/session";
import { rememberWorkspace } from "@/server/workspace";
import { inviteErrorMessage } from "./messages";

export type AcceptState = { message?: string };

const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export async function acceptInviteAction(_prev: AcceptState, formData: FormData): Promise<AcceptState> {
  const session = await requireSession();
  const token = tokenSchema.safeParse(formData.get("token"));
  if (!token.success || !session.email) return { message: inviteErrorMessage("invalid_invite") };
  const limit = await consumeRateLimit(getDb(), { key: `invite-accept:user:${session.userId}`, limit: 10, windowSeconds: 900 });
  if (!limit.allowed) return { message: "Too many attempts. Try again in 15 minutes." };
  let workspaceId: string;
  try {
    // The email comes from the verified session, so only the invited address can accept.
    ({ workspaceId } = await acceptInvitation(getDb(), { token: token.data, userId: session.userId, email: session.email }));
  } catch (e) {
    if (e instanceof DomainError) return { message: inviteErrorMessage(e.code) };
    throw e;
  }
  await rememberWorkspace(workspaceId);
  redirect("/app");
}
```

- [ ] **Step 2: Form** `apps/web/src/app/invite/[token]/accept-form.tsx`

```tsx
"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-message";
import { acceptInviteAction, type AcceptState } from "./actions";

export function AcceptForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<AcceptState, FormData>(acceptInviteAction, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <FormMessage>{state.message}</FormMessage>
      <Button type="submit" size="lg" disabled={pending} className="w-full">{pending ? "Joining…" : "Accept invite"}</Button>
    </form>
  );
}
```

- [ ] **Step 3: Page** `apps/web/src/app/invite/[token]/page.tsx`

```tsx
import { getInvitationForToken } from "@svp/db";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EntrySheet } from "@/components/shell/entry-sheet";
import { buttonVariants } from "@/components/ui/button";
import { capitalize, maskEmail } from "@/lib/format";
import { getDb } from "@/server/db";
import { getSession } from "@/server/session";
import { AcceptForm } from "./accept-form";
import { inviteErrorMessage } from "./messages";

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const session = await getSession();
  if (!session) redirect(`/sign-in?next=${encodeURIComponent(`/invite/${token}`)}`);

  const invite = TOKEN.test(token) ? await getInvitationForToken(getDb(), token) : null;
  if (!invite || invite.status !== "valid") {
    const code = !invite ? "invalid_invite" : invite.status === "expired" ? "invite_expired" : "invite_used";
    return (
      <EntrySheet title="This invite can't be used" lede={inviteErrorMessage(code)}>
        <Link href="/app" className={buttonVariants({ intent: "secondary", size: "lg", className: "w-full" })}>Go to the app</Link>
      </EntrySheet>
    );
  }

  // Don't reveal the workspace to a different signed-in account; show only a masked address.
  if (invite.email !== (session.email ?? "").toLowerCase()) {
    return (
      <EntrySheet
        title="Wrong account"
        lede={`This invite is for ${maskEmail(invite.email)}. You're signed in as ${session.email ?? "another account"}.`}
        footnote="Sign out, open the invite link again, and sign in with the invited address."
      >
        <form action="/auth/sign-out" method="post">
          <button type="submit" className={buttonVariants({ size: "lg", className: "w-full" })}>Sign out</button>
        </form>
      </EntrySheet>
    );
  }

  return (
    <EntrySheet
      title={`Join ${invite.workspaceName}`}
      lede={`You've been invited as ${capitalize(invite.role)}.`}
      footnote="You can belong to several workspaces and switch between them."
    >
      <AcceptForm token={token} />
    </EntrySheet>
  );
}
```

- [ ] **Step 4: Verify and commit**

```bash
pnpm --filter @svp/web typecheck && pnpm --filter @svp/web lint && pnpm --filter @svp/web test
git add apps/web && git commit -m "feat(web): accept an invitation with the invited email"
```

---

### Task 14: Platform admin — reset a user's two-step verification

**Files:** Create `apps/web/src/app/admin/users/{page.tsx,actions.ts,find-user-form.tsx}`; modify `apps/web/src/app/admin/layout.tsx`

- [ ] **Step 1: Actions** `apps/web/src/app/admin/users/actions.ts`

```ts
"use server";
import { findUserByEmail, recordMfaReset } from "@svp/db";
import { z } from "zod";
import { requirePlatformAdmin } from "@/server/admin";
import { getDb } from "@/server/db";
import { createSupabaseAdminClient } from "@/server/supabase-admin";

export type FoundUser = { id: string; email: string; factorCount: number };
export type FindUserState = { user?: FoundUser; message?: string };

// A server action (POST), not a GET search, so the email never lands in URLs or request logs.
export async function findUserAction(_prev: FindUserState, formData: FormData): Promise<FindUserState> {
  await requirePlatformAdmin("/admin/users");
  const email = z.email().safeParse(String(formData.get("email") ?? "").trim().toLowerCase());
  if (!email.success) return { message: "Enter a valid email address." };
  const user = await findUserByEmail(getDb(), email.data);
  if (!user) return { message: "No account uses that email." };
  const { data, error } = await createSupabaseAdminClient().auth.admin.mfa.listFactors({ userId: user.id });
  if (error) return { message: "Couldn't load this person's two-step verification. Try again." };
  return { user: { ...user, factorCount: data.factors.length } };
}

/** Bound to a user ID on the client; validated and the admin re-checked here. */
export async function resetMfaAction(userId: string): Promise<{ error?: string }> {
  const admin = await requirePlatformAdmin("/admin/users");
  const id = z.uuid().safeParse(userId);
  if (!id.success) return { error: "That account no longer exists." };
  if (id.data === admin.userId) return { error: "Change your own two-step verification in Security settings." };
  const mfa = createSupabaseAdminClient().auth.admin.mfa;
  const { data, error } = await mfa.listFactors({ userId: id.data });
  if (error) return { error: "Couldn't reach the authentication service. Try again." };
  for (const factor of data.factors) {
    const res = await mfa.deleteFactor({ id: factor.id, userId: id.data });
    if (res.error) return { error: "Couldn't remove every authenticator app. Try again." };
  }
  await recordMfaReset(getDb(), { adminUserId: admin.userId, userId: id.data, factorCount: data.factors.length });
  return {};
}
```

- [ ] **Step 2: Form** `apps/web/src/app/admin/users/find-user-form.tsx`

```tsx
"use client";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { Field } from "@/components/ui/field";
import { StatusTag } from "@/components/ui/status-tag";
import { findUserAction, resetMfaAction, type FindUserState } from "./actions";

export function FindUserForm() {
  const [state, action, pending] = useActionState<FindUserState, FormData>(findUserAction, {});
  const [resetIds, setResetIds] = useState<string[]>([]);
  const user = state.user;
  const factorCount = user && resetIds.includes(user.id) ? 0 : (user?.factorCount ?? 0);

  return (
    <div className="flex flex-col gap-5">
      <form action={action} className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="flex-1">
          <Field id="lookup-email" name="email" type="email" label="Email" autoComplete="off" required error={state.message} />
        </div>
        <Button type="submit" disabled={pending} className="sm:mt-[26px]">{pending ? "Looking up…" : "Find person"}</Button>
      </form>
      {user && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-rule px-4 py-3">
          <div className="flex flex-col">
            <span className="font-medium">{user.email}</span>
            <span className="text-sm text-muted tabular-nums">
              {factorCount} authenticator {factorCount === 1 ? "app" : "apps"}
            </span>
          </div>
          {factorCount > 0 ? (
            <ConfirmAction
              trigger="Reset"
              triggerLabel={`Reset two-step verification for ${user.email}`}
              title={`Reset two-step verification for ${user.email}?`}
              description="Only do this after confirming who they are another way, such as a call. Their authenticator apps are removed; they sign in with an email code and can set up a new one. This is recorded in the audit log."
              confirmLabel="Reset two-step verification"
              action={resetMfaAction.bind(null, user.id)}
              successMessage="Two-step verification reset"
              onSuccess={() => setResetIds((ids) => [...ids, user.id])}
            />
          ) : (
            <StatusTag tone="neutral">Off</StatusTag>
          )}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Page** `apps/web/src/app/admin/users/page.tsx`

```tsx
import { PageHeader, Sheet } from "@/components/ui/sheet";
import { requirePlatformAdmin } from "@/server/admin";
import { FindUserForm } from "./find-user-form";

export default async function AdminUsersPage() {
  await requirePlatformAdmin("/admin/users");
  return (
    <>
      <PageHeader title="Users">Reset two-step verification for someone who lost their authenticator app.</PageHeader>
      <Sheet title="Reset two-step verification" titleId="reset-heading" className="max-w-[720px]">
        <FindUserForm />
      </Sheet>
    </>
  );
}
```

In `apps/web/src/app/admin/layout.tsx`, change the `nav` array to:

```tsx
      nav={[
        { href: "/admin/codes", label: "Access codes", icon: "codes" },
        { href: "/admin/users", label: "Users", icon: "users" },
        { href: "/app", label: "Back to app", icon: "back", exact: true },
      ]}
```

- [ ] **Step 4: Verify and commit**

```bash
pnpm --filter @svp/web typecheck && pnpm --filter @svp/web lint
git add apps/web && git commit -m "feat(web): platform admin resets a user's two-step verification"
```

---
### Task 15: End-to-end tests

**Files:** Modify `apps/web/e2e/helpers.ts`; create `apps/web/e2e/members.spec.ts`, `apps/web/e2e/admin-users.spec.ts`

- [ ] **Step 1: Helpers.** In `apps/web/e2e/helpers.ts`, replace the `signIn` function with:

```ts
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
```

(`seedAccessCode` and `totpCode` are defined further down the same file; that's fine because these helpers only call them when a test runs.)

- [ ] **Step 2: Members journey** `apps/web/e2e/members.spec.ts`

```ts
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
```

- [ ] **Step 3: Admin MFA reset journey** `apps/web/e2e/admin-users.spec.ts`

```ts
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
```

Note on `totp-secret`: since 1B's polish the key is rendered in 4-character groups; `textContent()` has no spaces between the group spans, and `.replace(/\s+/g, "")` keeps the helpers robust either way.

- [ ] **Step 4: Run**

```bash
pnpm --filter @svp/web e2e
```
Expected: all tests PASS (existing 5 + 3 new), no axe violations, no CSP violations.

- [ ] **Step 5: Commit**

```bash
git add apps/web/e2e && git commit -m "test(web): invites, member management, and admin MFA reset journeys"
```

---

### Task 16: Docs

**Files:** `docs/REQUIREMENTS.md`, `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/SETUP.md`, `docs/NOTES.md`

- [ ] **Step 1: REQUIREMENTS task 11.** Replace the first acceptance criterion with:
  `- [ ] Invite members with roles (Admin, Editor, Viewer; never Owner) by a one-time link valid 7 days for the invited email only; seats limited by plan and held by pending invites; Viewer seats free and unlimited on paid plans; Admin/Editor roles on Pro and Agency. Owners and Admins change roles and remove members; only an Owner can change an Owner; every workspace keeps an Owner. People in several workspaces switch between them.`
  Add under task 14's criteria: `  - [ ] Reset a user's two-step verification (after confirming their identity out of band); audited.`
- [ ] **Step 2: ARCHITECTURE Code map.** Replace the `workspaces` and `accounts` rows with:

```markdown
| accounts (profiles, platform admins, user lookup) | — | `accounts/` | admin guard `src/server/admin.ts`; MFA reset `admin/users/` (Auth Admin API: `src/server/supabase-admin.ts`) |
| workspaces (members, roles, seats, invitations) | `workspaces/` (roles, permissions, seats, invite tokens) | `workspaces/` | `onboarding/`, `app/layout.tsx`, `app/workspaces/` (switcher), `app/settings/members/`, `invite/[token]/`; current workspace: `src/server/workspace.ts` |
```

  And add to the "Cross-cutting" list under `apps/web/src/`: `components/ui/confirm-action.tsx` (irreversible actions), `components/ui/one-time-secret-dialog.tsx` (codes, invite links).
- [ ] **Step 3: SECURITY.md**, under the authorization section, add:
  `- \`workspace_members\` and \`invitations\` are read-only through the Supabase REST API (RLS); all writes go through \`@svp/db\` services with explicit role, plan, and seat checks. A check constraint forbids Owner invitations; a trigger keeps at least one Owner and blocks owner-role changes by signed-in non-owners. Invite tokens are 256-bit, stored hashed, single use, bound to the invited email.`
  `- The Supabase secret key (\`SUPABASE_SECRET_KEY\`) is server-only and used only by platform-admin tools (Auth Admin API).`
- [ ] **Step 4: SETUP.md** — in §8 (Supabase staging) add: `- [ ] Copy the **secret key** into Vercel as \`SUPABASE_SECRET_KEY\` (server-only; never \`NEXT_PUBLIC_\`).`
- [ ] **Step 5: NOTES.md** — delete the "Owner role protection" and "MFA recovery" items (done). Add under "To revisit": `- **Invite emails** (2026-10-08): invites are copy-once links for now; send them by email through Resend when it's set up (tester stage).` and `- **Recovery codes** (2026-10-08): self-service MFA recovery codes as an alternative to the platform-admin reset.`
- [ ] **Step 6: Commit**

```bash
git add docs && git commit -m "docs: team management, invite links, MFA reset; code map rows"
```

---

### Task 17: Full check and draft PR

- [ ] **Step 1:** `pnpm typecheck && pnpm lint && pnpm test && pnpm --filter @svp/web e2e` → all PASS.
- [ ] **Step 2:** `pnpm --filter @svp/db exec drizzle-kit generate --name check` → expect "No schema changes" (migrations 0005 and 0006 already describe the schema). Delete any file it creates if it doesn't say that, and fix the schema instead.
- [ ] **Step 3:**

```bash
git push -u origin feat/foundation-1c
gh pr create --draft --base main --title "Foundation 1C: members, invitations, owner protection, MFA reset" --body "Implements docs/superpowers/plans/2026-10-08-foundation-1c-members-invites.md."
```
Wait for CI to pass (`gh run watch`).

---

### Task 18: Design pass on the new screens (Impeccable)

> **STOP — owner model switch:** before starting this task, tell the owner: "Task 18 is next. Please switch to Opus (`/model` → Opus) and reply 'continue'." Wait for the reply; do not start the task on another model.

- [ ] **Step 1:** Run `/impeccable polish` on `/app/settings/members` (with pending invites and several members), `/invite/[token]` (valid, wrong account, expired), `/app/workspaces`, and `/admin/users`, against DESIGN.md (Inspection Report, calm finish). Keep every label, accessible name, and test id that e2e uses.
- [ ] **Step 2:** Re-run `pnpm --filter @svp/web lint && pnpm --filter @svp/web e2e` (axe and CSP guards must stay clean). If new reusable patterns appeared, update DESIGN.md through the Impeccable documenter.
- [ ] **Step 3:** `git add -A && git commit -m "feat(web): polish members, invite, switcher, and admin users screens"`

---

### Task 19: Security review and merge

> **STOP — owner model switch:** before starting this task, tell the owner: "Task 19 is next. Please switch to Opus (`/model` → Opus) and reply 'continue'." Wait for the reply; do not start the task on another model.

- [ ] **Step 1:** Full local run: `pnpm typecheck && pnpm lint && pnpm test && pnpm --filter @svp/web e2e`.
- [ ] **Step 2:** Run `/security-review` on the branch. Focus: invitation token handling and email binding, seat races, role-change authorization, bound server-action IDs, RLS write-lock and trigger, current-workspace cookie, Auth Admin API usage. Fix confirmed findings with tests.
- [ ] **Step 3:** Push, wait for CI green, mark the PR ready, merge with a merge commit, delete the branch, pull `main`.

---

## Self-review notes

- **Requirements covered:** task 11 invites with roles and plan seats (Tasks 2, 5, 12, 13), viewer seats free on paid plans (Task 2 `usesSeat`), roles gated by plan (Task 2 `checkSeat`), role changes and removal (Tasks 6, 12), audit of role changes (Tasks 5–7); task 14 MFA reset (Tasks 7, 8, 14); the NOTES owner-role item (Task 3, database-level, with tests); owner decisions 1–3.
- **Two layers everywhere:** services check role, plan, and seats; the database refuses REST writes to members and invitations, Owner invitations, and losing the last Owner.
- **Out of scope (recorded in NOTES or here):** emailed invites, recovery codes, ownership transfer, leaving a workspace yourself, add-on seats, deleting a workspace.
- **Known trade-off:** accepting an invite doesn't re-check seats (the pending invite already holds one); after a plan downgrade, existing invites can still be accepted. Downgrades never remove people.
