import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { createDb } from "../client";
import { platformAdmins } from "../accounts/schema";
import { seedPlans } from "../plans/service";
import { createAccessCode } from "../access-codes/service";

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
