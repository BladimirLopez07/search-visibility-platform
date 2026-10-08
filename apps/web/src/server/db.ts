import { createDb } from "@svp/db";
import { serverEnv } from "./env";

type Holder = { svpDb?: ReturnType<typeof createDb> };
const holder = globalThis as unknown as Holder;

function getDbHandle() {
  if (!holder.svpDb) {
    holder.svpDb = createDb(serverEnv().DATABASE_URL);
  }
  return holder.svpDb;
}

/** Admin connection (bypasses RLS). Wrap user requests in asUser() from @svp/db. */
export const getDb = () => getDbHandle().db;
