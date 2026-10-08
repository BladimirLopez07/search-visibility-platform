import { sql } from "drizzle-orm";
import { createDb } from "../client";
import { platformAdmins } from "../accounts/schema";

const email = process.argv[2];
const url = process.env.DATABASE_URL;
if (!email) throw new Error("Usage: pnpm --filter @svp/db make-admin <email>");
if (!url) throw new Error("DATABASE_URL is required");

const { db, close } = createDb(url);
const rows = await db.execute<{ id: string }>(sql`select id from auth.users where email = ${email} limit 1`);
const user = rows[0];
if (!user) throw new Error(`No user with email ${email}. Sign up first.`);
await db.insert(platformAdmins).values({ userId: user.id }).onConflictDoNothing();
await close();
console.log(`${email} is now a platform admin.`);
