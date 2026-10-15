import { describe, expect, it, vi } from "vitest";
import { verifyTurnstile } from "@/server/turnstile";

const respond = (body: unknown) => vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify(body)));

describe("verifyTurnstile()", () => {
  it("accepts a token Cloudflare confirms, sending secret, token, and IP", async () => {
    const fetchImpl = respond({ success: true });
    expect(await verifyTurnstile("token", "203.0.113.9", { secret: "secret", fetchImpl })).toBe(true);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    const body = init.body as URLSearchParams;
    expect([body.get("secret"), body.get("response"), body.get("remoteip")]).toEqual(["secret", "token", "203.0.113.9"]);
  });

  it("rejects empty tokens, refusals, and network errors", async () => {
    expect(await verifyTurnstile("", null, { secret: "s", fetchImpl: respond({ success: true }) })).toBe(false);
    expect(await verifyTurnstile("t", null, { secret: "s", fetchImpl: respond({ success: false }) })).toBe(false);
    const broken = vi.fn(async () => Promise.reject(new Error("offline")));
    expect(await verifyTurnstile("t", null, { secret: "s", fetchImpl: broken })).toBe(false);
  });

  describe("in staging and production (expect given)", () => {
    const expect_ = { hostname: "app.example.org", action: "public-scan" };
    const ok = { success: true, hostname: "app.example.org", action: "public-scan" };

    it("accepts a token issued for this host and action", async () => {
      expect(await verifyTurnstile("t", null, { secret: "s", expect: expect_, fetchImpl: respond(ok) })).toBe(true);
    });

    it("rejects a token issued on another host or for another action", async () => {
      expect(await verifyTurnstile("t", null, { secret: "s", expect: expect_, fetchImpl: respond({ ...ok, hostname: "evil.example" }) })).toBe(false);
      expect(await verifyTurnstile("t", null, { secret: "s", expect: expect_, fetchImpl: respond({ ...ok, action: "login" }) })).toBe(false);
    });

    it("rejects results from Cloudflare's testing keys", async () => {
      const testing = { ...ok, metadata: { result_with_testing_key: true } };
      expect(await verifyTurnstile("t", null, { secret: "s", expect: expect_, fetchImpl: respond(testing) })).toBe(false);
    });
  });
});
