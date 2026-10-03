import { createDb } from "@svp/db";

type Holder = { svpDb?: ReturnType<typeof createDb> };
const holder = globalThis as unknown as Holder;

function getDbHandle() {
  if (!holder.svpDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is required");
    holder.svpDb = createDb(url);
  }
  return holder.svpDb;
}

/** Admin connection (bypasses RLS). Wrap user requests in asUser() from @svp/db. */
export const getDb = () => getDbHandle().db;
