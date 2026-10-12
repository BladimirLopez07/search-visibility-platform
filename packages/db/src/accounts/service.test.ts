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
