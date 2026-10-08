import { DomainError } from "@svp/core";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanup, close, createTestUser, db, trackCode, trackWorkspace } from "../../test/helpers";
import { platformAdmins } from "../accounts/schema";
import { auditLog } from "../audit/schema";
import { getWorkspacePlan, seedPlans } from "../plans/service";
import { workspaceMembers } from "../workspaces/schema";
import { createWorkspace } from "../workspaces/service";
import { accessCodes } from "./schema";
import { createAccessCode, redeemAccessCode, revokeAccessCode } from "./service";

let admin: string, owner: string, editor: string;
const now = new Date("2026-10-02T12:00:00Z");

async function newWorkspace() {
  const ws = await createWorkspace(db, { userId: owner, name: "Tester WS" });
  trackWorkspace(ws.id);
  return ws.id;
}
async function newCode(opts: Partial<{ maxRedemptions: number; expiresAt: Date | null }> = {}) {
  const res = await createAccessCode(
    db,
    { adminUserId: admin, planId: "pro", durationDays: 90, maxRedemptions: opts.maxRedemptions ?? 5, expiresAt: opts.expiresAt ?? null, note: "test" },
    new Date(now.getTime() - 60_000),
  );
  trackCode(res.id);
  return res;
}
const expectCode = async (p: Promise<unknown>, code: string) => {
  await expect(p).rejects.toBeInstanceOf(DomainError);
  await expect(p).rejects.toMatchObject({ code });
};

beforeAll(async () => {
  await seedPlans(db);
  admin = await createTestUser();
  owner = await createTestUser();
  editor = await createTestUser();
  await db.insert(platformAdmins).values({ userId: admin });
});
afterAll(async () => {
  await cleanup();
  await close();
});

describe("createAccessCode()", () => {
  it("returns the code once and stores only a hash and hint", async () => {
    const { id, code } = await newCode();
    expect(code).toMatch(/^SVP-/);
    const [row] = await db.select().from(accessCodes).where(eq(accessCodes.id, id));
    expect(row!.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row!.codeHint).toBe(`SVP-${code.slice(4, 8)}…`);
    expect(JSON.stringify(row)).not.toContain(code.slice(4));
  });

  it("refuses non-admins", async () => {
    await expectCode(
      createAccessCode(db, { adminUserId: owner, planId: "pro", durationDays: 30, maxRedemptions: 1, expiresAt: null }, now),
      "forbidden",
    );
  });

  it("refuses the free plan and out-of-range values", async () => {
    await expectCode(createAccessCode(db, { adminUserId: admin, planId: "free", durationDays: 30, maxRedemptions: 1, expiresAt: null }, now), "invalid_plan");
    await expectCode(createAccessCode(db, { adminUserId: admin, planId: "pro", durationDays: 0, maxRedemptions: 1, expiresAt: null }, now), "invalid_duration");
    await expectCode(createAccessCode(db, { adminUserId: admin, planId: "pro", durationDays: 30, maxRedemptions: 0, expiresAt: null }, now), "invalid_max_redemptions");
  });
});

describe("redeemAccessCode()", () => {
  it("activates the plan for the code's duration and audits it", async () => {
    const ws = await newWorkspace();
    const { code } = await newCode();
    const res = await redeemAccessCode(db, { userId: owner, workspaceId: ws, code: code.toLowerCase() }, now);
    expect(res.planId).toBe("pro");
    expect(res.endsAt.toISOString()).toBe("2026-12-31T12:00:00.000Z");
    expect((await getWorkspacePlan(db, ws, now)).id).toBe("pro");
    const audit = await db.select().from(auditLog).where(eq(auditLog.workspaceId, ws));
    expect(audit.map((a) => a.action)).toContain("access_code.redeemed");
  });

  it("rejects malformed and unknown codes", async () => {
    const ws = await newWorkspace();
    await expectCode(redeemAccessCode(db, { userId: owner, workspaceId: ws, code: "nope" }, now), "invalid_code");
    await expectCode(redeemAccessCode(db, { userId: owner, workspaceId: ws, code: "SVP-" + "0000-".repeat(6) + "0000" }, now), "invalid_code");
  });

  it("only lets the owner redeem", async () => {
    const ws = await newWorkspace();
    await db.insert(workspaceMembers).values({ workspaceId: ws, userId: editor, role: "editor" });
    const { code } = await newCode();
    await expectCode(redeemAccessCode(db, { userId: editor, workspaceId: ws, code }, now), "forbidden");
  });

  it("rejects revoked, expired, used-up, and repeat redemptions", async () => {
    const revoked = await newCode();
    await revokeAccessCode(db, { adminUserId: admin, codeId: revoked.id }, now);
    await expectCode(redeemAccessCode(db, { userId: owner, workspaceId: await newWorkspace(), code: revoked.code }, now), "code_revoked");

    const expired = await newCode({ expiresAt: new Date(now.getTime() - 1000) });
    await expectCode(redeemAccessCode(db, { userId: owner, workspaceId: await newWorkspace(), code: expired.code }, now), "code_expired");

    const single = await newCode({ maxRedemptions: 1 });
    const ws1 = await newWorkspace();
    await redeemAccessCode(db, { userId: owner, workspaceId: ws1, code: single.code }, now);
    await expectCode(redeemAccessCode(db, { userId: owner, workspaceId: ws1, code: single.code }, now), "already_redeemed");
    await expectCode(redeemAccessCode(db, { userId: owner, workspaceId: await newWorkspace(), code: single.code }, now), "code_used_up");
  });
});
