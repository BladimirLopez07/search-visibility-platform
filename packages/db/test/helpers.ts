import { randomUUID } from "node:crypto";
import { inArray, sql } from "drizzle-orm";
import { createDb } from "../src/client";
import { accessCodes } from "../src/access-codes/schema";
import { workspaces } from "../src/workspaces/schema";

export const { db, close } = createDb(
  process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:55322/postgres",
);

const createdUsers: string[] = [];
const createdWorkspaces: string[] = [];
const createdCodes: string[] = [];

export async function createTestUser(): Promise<string> {
  const id = randomUUID();
  await db.execute(sql`
    insert into auth.users (id, email, aud, role, raw_user_meta_data)
    values (${id}, ${`test-${id}@example.test`}, 'authenticated', 'authenticated', ${JSON.stringify({ full_name: "Test User" })}::jsonb)
  `);
  createdUsers.push(id);
  return id;
}

export const trackWorkspace = (id: string) => createdWorkspaces.push(id);
export const trackCode = (id: string) => createdCodes.push(id);

export async function cleanup(): Promise<void> {
  if (createdWorkspaces.length) await db.delete(workspaces).where(inArray(workspaces.id, createdWorkspaces));
  if (createdCodes.length) await db.delete(accessCodes).where(inArray(accessCodes.id, createdCodes));
  for (const id of createdUsers) await db.execute(sql`delete from auth.users where id = ${id}`);
  createdUsers.length = createdWorkspaces.length = createdCodes.length = 0;
}

/** Drizzle wraps Postgres errors ("Failed query: …"); the database's own message is in `cause`. */
export async function rejectionMessage(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    const err = e as { message: string; cause?: { message?: string } };
    return err.cause?.message ?? err.message;
  }
  throw new Error("expected the promise to reject");
}
