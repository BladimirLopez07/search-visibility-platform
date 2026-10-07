import { sql } from "drizzle-orm";
import type { Db, Tx } from "./client";

/** Claims from a verified Supabase session. Never build these from client input. */
export type UserClaims = { sub: string; email?: string };

/**
 * Runs `fn` in a transaction as the `authenticated` role with the user's JWT
 * claims, so Postgres RLS policies apply. Settings are transaction-local.
 */
export async function asUser<T>(db: Db, claims: UserClaims, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    const jwt = JSON.stringify({ ...claims, role: "authenticated" });
    await tx.execute(sql`select set_config('request.jwt.claims', ${jwt}, true), set_config('request.jwt.claim.sub', ${claims.sub}, true)`);
    await tx.execute(sql`set local role authenticated`);
    return fn(tx);
  });
}
