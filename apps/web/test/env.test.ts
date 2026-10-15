import { describe, expect, it } from "vitest";
import { parseServerEnv } from "@/server/env";

const valid = {
  DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:55322/postgres",
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
  SUPABASE_SECRET_KEY: "sb_secret_x",
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
  TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
};

describe("parseServerEnv()", () => {
  it("accepts a complete environment and defaults Google sign-in to off", () => {
    expect(parseServerEnv(valid)).toMatchObject({ ...valid, NEXT_PUBLIC_GOOGLE_AUTH_ENABLED: false });
    expect(parseServerEnv({ ...valid, NEXT_PUBLIC_GOOGLE_AUTH_ENABLED: "true" }).NEXT_PUBLIC_GOOGLE_AUTH_ENABLED).toBe(true);
  });

  it("names every missing or malformed variable in one error, without echoing values", () => {
    const run = () => parseServerEnv({ DATABASE_URL: "not a url", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "secret-ish" });
    expect(run).toThrow(/DATABASE_URL/);
    expect(run).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
    expect(run).not.toThrow(/secret-ish|not a url/);
  });

  it("rejects a Google flag that isn't true or false", () => {
    expect(() => parseServerEnv({ ...valid, NEXT_PUBLIC_GOOGLE_AUTH_ENABLED: "yes" })).toThrow(/NEXT_PUBLIC_GOOGLE_AUTH_ENABLED/);
  });

  it("requires the server-only Supabase secret key", () => {
    expect(() => parseServerEnv({ ...valid, SUPABASE_SECRET_KEY: undefined })).toThrow(/SUPABASE_SECRET_KEY/);
  });

  it("requires the Turnstile keys and accepts the local scan settings", () => {
    expect(() => parseServerEnv({ ...valid, TURNSTILE_SECRET_KEY: undefined })).toThrow(/TURNSTILE_SECRET_KEY/);
    expect(() => parseServerEnv({ ...valid, NEXT_PUBLIC_TURNSTILE_SITE_KEY: undefined })).toThrow(/NEXT_PUBLIC_TURNSTILE_SITE_KEY/);
    expect(parseServerEnv({ ...valid, APP_STAGE: "local", SCAN_ALLOW_LOOPBACK_PORTS: "4555" })).toMatchObject({ APP_STAGE: "local", SCAN_ALLOW_LOOPBACK_PORTS: "4555" });
    expect(() => parseServerEnv({ ...valid, APP_STAGE: "prod" })).toThrow(/APP_STAGE/);
  });
});
