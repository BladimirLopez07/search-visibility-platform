import { DomainError, hashInviteToken } from "@svp/core";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanup, close, createTestUser, db, trackWorkspace } from "../../test/helpers";
import { auditLog } from "../audit/schema";
import { entitlements } from "../plans/schema";
import { seedPlans } from "../plans/service";
import { invitations, workspaceMembers } from "./schema";
import {
  acceptInvitation,
  changeMemberRole,
  countSeatsUsed,
  createInvitation,
  createWorkspace,
  getInvitationForToken,
  getMemberRole,
  listMembers,
  listPendingInvitations,
  listUserWorkspaces,
  removeMember,
  revokeInvitation,
} from "./service";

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
