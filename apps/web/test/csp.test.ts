import { describe, expect, it } from "vitest";
import { buildCsp, createNonce } from "@/lib/csp";

const directives = (csp: string) =>
  Object.fromEntries(csp.split(";").map((d) => d.trim()).filter(Boolean).map((d) => { const [k, ...v] = d.split(" "); return [k, v]; }));

describe("buildCsp()", () => {
  const base = { nonce: "abc123", isDev: false, supabaseUrl: "https://proj.supabase.co", googleAuth: false };

  it("allows only same-site scripts carrying this request's nonce", () => {
    const d = directives(buildCsp(base));
    expect(d["script-src"]).toEqual(["'self'", "'nonce-abc123'", "'strict-dynamic'"]);
    expect(d["script-src"]).not.toContain("'unsafe-inline'");
    expect(d["script-src"]).not.toContain("'unsafe-eval'");
  });

  it("locks down framing, plugins, base URI, and network targets", () => {
    const d = directives(buildCsp(base));
    expect(d["default-src"]).toEqual(["'self'"]);
    expect(d["frame-ancestors"]).toEqual(["'none'"]);
    expect(d["object-src"]).toEqual(["'none'"]);
    expect(d["base-uri"]).toEqual(["'self'"]);
    expect(d["connect-src"]).toEqual(["'self'"]);
    expect(d["img-src"]).toEqual(["'self'", "data:", "blob:"]);
    expect(d["upgrade-insecure-requests"]).toEqual([]);
  });

  it("allows only Cloudflare Turnstile to be framed", () => {
    expect(directives(buildCsp(base))["frame-src"]).toEqual(["https://challenges.cloudflare.com"]);
  });

  it("lets forms redirect only to Supabase Auth, plus Google when Google sign-in is on", () => {
    expect(directives(buildCsp(base))["form-action"]).toEqual(["'self'", "https://proj.supabase.co"]);
    expect(directives(buildCsp({ ...base, googleAuth: true }))["form-action"]).toEqual([
      "'self'",
      "https://proj.supabase.co",
      "https://accounts.google.com",
    ]);
  });

  it("adds unsafe-eval only in development (React dev tooling) and skips the https upgrade there", () => {
    const d = directives(buildCsp({ ...base, isDev: true, supabaseUrl: "http://127.0.0.1:55321" }));
    expect(d["script-src"]).toContain("'unsafe-eval'");
    expect(d["upgrade-insecure-requests"]).toBeUndefined();
  });
});

describe("createNonce()", () => {
  it("is base64 and different every time", () => {
    const a = createNonce();
    expect(a).toMatch(/^[A-Za-z0-9+/]+=*$/);
    expect(a.length).toBeGreaterThanOrEqual(22);
    expect(createNonce()).not.toBe(a);
  });
});
