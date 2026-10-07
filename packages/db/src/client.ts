import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;

/**
 * The admin connection. It bypasses RLS: use it only in trusted services that
 * check permissions explicitly, or wrap work in asUser() to enforce RLS.
 */
export function createDb(url: string): { db: Db; close: () => Promise<void> } {
  const client = postgres(url, { prepare: false });
  return { db: drizzle(client, { schema }), close: () => client.end() };
}
