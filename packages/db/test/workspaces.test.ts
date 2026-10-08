import { DomainError } from "@svp/core";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditLog, entitlements } from "../src/schema";
import { seedPlans } from "../src/seed";
import { createWorkspace, getMemberRole, getWorkspacePlan, getWorkspacePlanStatus } from "../src/services/workspaces";
import { cleanup, close, createTestUser, db, trackWorkspace } from "./helpers";

let user: string;
beforeAll(async () => {
  await seedPlans(db);
  user = await createTestUser();
});
afterAll(async () => {
  await cleanup();
  await close();
});

describe("createWorkspace()", () => {
  it("creates the workspace with the creator as owner and audits it", async () => {
    const ws = await createWorkspace(db, { userId: user, name: "  Acme Agency  " });
    trackWorkspace(ws.id);
    expect(ws.name).toBe("Acme Agency");
    expect(await getMemberRole(db, ws.id, user)).toBe("owner");
    const audit = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.workspaceId, ws.id), eq(auditLog.action, "workspace.created")));
    expect(audit).toHaveLength(1);
  });

  it("rejects empty and overlong names", async () => {
    await expect(createWorkspace(db, { userId: user, name: "   " })).rejects.toBeInstanceOf(DomainError);
    await expect(createWorkspace(db, { userId: user, name: "x".repeat(81) })).rejects.toBeInstanceOf(DomainError);
  });
});

describe("getWorkspacePlan()", () => {
  it("is Free without entitlements and follows an active one", async () => {
    const ws = await createWorkspace(db, { userId: user, name: "Plan test" });
    trackWorkspace(ws.id);
    expect((await getWorkspacePlan(db, ws.id)).id).toBe("free");
    await db.insert(entitlements).values({ workspaceId: ws.id, planId: "pro", source: "manual", startsAt: new Date(Date.now() - 1000), endsAt: null });
    const plan = await getWorkspacePlan(db, ws.id);
    expect(plan.id).toBe("pro");
    expect(plan.limits.projects).toBe(5);
  });
});

describe("getWorkspacePlanStatus()", () => {
  it("reports no end date on Free, and the latest end date and source of the active plan", async () => {
    const ws = await createWorkspace(db, { userId: user, name: "Status test" });
    trackWorkspace(ws.id);
    expect(await getWorkspacePlanStatus(db, ws.id)).toMatchObject({ plan: { id: "free" }, endsAt: null, source: null });
    const soon = new Date(Date.now() + 10 * 86_400_000);
    const later = new Date(Date.now() + 30 * 86_400_000);
    const past = new Date(Date.now() - 1000);
    await db.insert(entitlements).values([
      { workspaceId: ws.id, planId: "pro", source: "code", startsAt: past, endsAt: soon },
      { workspaceId: ws.id, planId: "pro", source: "code", startsAt: past, endsAt: later },
      { workspaceId: ws.id, planId: "starter", source: "manual", startsAt: past, endsAt: null },
    ]);
    const status = await getWorkspacePlanStatus(db, ws.id);
    expect(status.plan.id).toBe("pro");
    expect(status.endsAt?.getTime()).toBe(later.getTime());
    expect(status.source).toBe("code");
  });
});

describe("getMemberRole()", () => {
  it("returns null for non-members", async () => {
    const ws = await createWorkspace(db, { userId: user, name: "Other" });
    trackWorkspace(ws.id);
    const stranger = await createTestUser();
    expect(await getMemberRole(db, ws.id, stranger)).toBeNull();
  });
});
