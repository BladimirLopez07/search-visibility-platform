import { randomUUID } from "node:crypto";
import { like } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { rateLimits } from "../src/schema";
import { consumeRateLimit } from "../src/services/rate-limit";
import { close, db } from "./helpers";

const prefix = `test:${randomUUID()}`;
afterAll(async () => {
  await db.delete(rateLimits).where(like(rateLimits.key, `${prefix}%`));
  await close();
});

describe("consumeRateLimit()", () => {
  it("allows up to the limit within one window, then refuses", async () => {
    const now = new Date("2026-10-07T12:00:30Z");
    const opts = { key: `${prefix}:a`, limit: 3, windowSeconds: 60 };
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await consumeRateLimit(db, opts, now));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false]);
    expect(results.map((r) => r.remaining)).toEqual([2, 1, 0, 0]);
  });

  it("starts fresh in the next window", async () => {
    const opts = { key: `${prefix}:b`, limit: 1, windowSeconds: 60 };
    expect((await consumeRateLimit(db, opts, new Date("2026-10-07T12:00:10Z"))).allowed).toBe(true);
    expect((await consumeRateLimit(db, opts, new Date("2026-10-07T12:00:50Z"))).allowed).toBe(false);
    expect((await consumeRateLimit(db, opts, new Date("2026-10-07T12:01:05Z"))).allowed).toBe(true);
  });

  it("keeps keys independent", async () => {
    const now = new Date("2026-10-07T12:00:00Z");
    await consumeRateLimit(db, { key: `${prefix}:c`, limit: 1, windowSeconds: 60 }, now);
    expect((await consumeRateLimit(db, { key: `${prefix}:d`, limit: 1, windowSeconds: 60 }, now)).allowed).toBe(true);
  });
});
