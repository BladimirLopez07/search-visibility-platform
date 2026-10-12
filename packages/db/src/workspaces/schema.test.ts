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
