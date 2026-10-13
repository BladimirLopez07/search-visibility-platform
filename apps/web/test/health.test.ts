import { describe, expect, it } from "vitest";

// A complete local environment: the server validates every required variable (src/server/env.ts).
process.env.DATABASE_URL ??= "postgresql://postgres:postgres@127.0.0.1:55322/postgres";
process.env.NEXT_PUBLIC_SUPABASE_URL ??= "http://127.0.0.1:55321";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??= "test-publishable-key";
process.env.SUPABASE_SECRET_KEY ??= "test-secret-key";
process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ??= "1x00000000000000000000AA";
process.env.TURNSTILE_SECRET_KEY ??= "1x0000000000000000000000000000000AA";

describe("GET /api/health", () => {
  it("reports ok when the database answers", async () => {
    const { GET } = await import("@/app/api/health/route");
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", db: "ok" });
  });
});
