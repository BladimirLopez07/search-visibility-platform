import { DomainError } from "@svp/core";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanup, close, createTestUser, db, trackWorkspace } from "../../test/helpers";
import { auditLog } from "../audit/schema";
import { entitlements } from "../plans/schema";
import { seedPlans } from "../plans/service";
import { invitations, workspaceMembers } from "./schema";
import { countSeatsUsed, createWorkspace, getMemberRole, listMembers, listUserWorkspaces } from "./service";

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

describe("getMemberRole()", () => {
  it("returns null for non-members", async () => {
    const ws = await createWorkspace(db, { userId: user, name: "Other" });
    trackWorkspace(ws.id);
    const stranger = await createTestUser();
    expect(await getMemberRole(db, ws.id, stranger)).toBeNull();
  });
});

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
