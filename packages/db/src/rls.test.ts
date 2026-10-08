import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanup, close, createTestUser, db, rejectionMessage, trackWorkspace } from "../test/helpers";
import { asUser } from "./rls";
import { seedPlans } from "./plans/service";
import { accessCodes, entitlements, workspaceMembers, workspaces } from "./schema";

let userA: string, userB: string, wsA: string, wsB: string;

beforeAll(async () => {
  await seedPlans(db);
  userA = await createTestUser();
  userB = await createTestUser();
  const [a] = await db.insert(workspaces).values({ name: "A", createdBy: userA }).returning();
  const [b] = await db.insert(workspaces).values({ name: "B", createdBy: userB }).returning();
  wsA = a!.id;
  wsB = b!.id;
  trackWorkspace(wsA);
  trackWorkspace(wsB);
  await db.insert(workspaceMembers).values([
    { workspaceId: wsA, userId: userA, role: "owner" },
    { workspaceId: wsB, userId: userB, role: "owner" },
  ]);
  await db.insert(entitlements).values({ workspaceId: wsB, planId: "pro", source: "manual", startsAt: new Date(), endsAt: null });
});

afterAll(async () => {
  await cleanup();
  await close();
});

describe("RLS as a signed-in user", () => {
  it("sees only workspaces they belong to", async () => {
    const rows = await asUser(db, { sub: userA }, (tx) => tx.select().from(workspaces));
    expect(rows.map((r) => r.id)).toEqual([wsA]);
  });

  it("cannot read another workspace's members or entitlements", async () => {
    const members = await asUser(db, { sub: userA }, (tx) =>
      tx.select().from(workspaceMembers).where(eq(workspaceMembers.workspaceId, wsB)),
    );
    const ents = await asUser(db, { sub: userA }, (tx) => tx.select().from(entitlements).where(eq(entitlements.workspaceId, wsB)));
    expect(members).toEqual([]);
    expect(ents).toEqual([]);
  });

  it("cannot rename another workspace", async () => {
    const updated = await asUser(db, { sub: userA }, (tx) =>
      tx.update(workspaces).set({ name: "hacked" }).where(eq(workspaces.id, wsB)).returning(),
    );
    expect(updated).toEqual([]);
  });

  it("cannot create workspaces directly", async () => {
    expect(
      await rejectionMessage(asUser(db, { sub: userA }, (tx) => tx.insert(workspaces).values({ name: "X", createdBy: userA }))),
    ).toMatch(/row-level security/);
  });

  it("can never read access codes", async () => {
    const rows = await asUser(db, { sub: userA }, (tx) => tx.select().from(accessCodes));
    expect(rows).toEqual([]);
  });

  it("gives a viewer read access but no writes", async () => {
    await db.insert(workspaceMembers).values({ workspaceId: wsA, userId: userB, role: "viewer" });
    const seen = await asUser(db, { sub: userB }, (tx) => tx.select().from(workspaces).where(eq(workspaces.id, wsA)));
    expect(seen).toHaveLength(1);
    const renamed = await asUser(db, { sub: userB }, (tx) =>
      tx.update(workspaces).set({ name: "viewer edit" }).where(eq(workspaces.id, wsA)).returning(),
    );
    expect(renamed).toEqual([]);
    expect(
      await rejectionMessage(
        asUser(db, { sub: userB }, (tx) => tx.insert(workspaceMembers).values({ workspaceId: wsA, userId: userB, role: "admin" })),
      ),
    ).toMatch(/row-level security|duplicate key/);
  });
});
