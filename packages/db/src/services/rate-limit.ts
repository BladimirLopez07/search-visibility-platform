import { sql } from "drizzle-orm";
import type { DbOrTx } from "../client";
import { rateLimits } from "../schema";

export type RateLimitOptions = { key: string; limit: number; windowSeconds: number };

/** Counts one attempt for `key` in the current fixed window. Atomic (single upsert). */
export async function consumeRateLimit(
  db: DbOrTx,
  opts: RateLimitOptions,
  now: Date = new Date(),
): Promise<{ allowed: boolean; remaining: number }> {
  const windowMs = opts.windowSeconds * 1000;
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  const [row] = await db
    .insert(rateLimits)
    .values({ key: opts.key, windowStart, count: 1 })
    .onConflictDoUpdate({ target: [rateLimits.key, rateLimits.windowStart], set: { count: sql`${rateLimits.count} + 1` } })
    .returning({ count: rateLimits.count });
  const count = row?.count ?? Number.MAX_SAFE_INTEGER;
  return { allowed: count <= opts.limit, remaining: Math.max(0, opts.limit - count) };
}
