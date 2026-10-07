import { describe, expect, it } from "vitest";
import { toSession } from "@/server/session";

describe("toSession()", () => {
  it("maps verified claims", () => {
    expect(toSession({ sub: "u1", email: "a@b.co", aal: "aal2" })).toEqual({ userId: "u1", email: "a@b.co", aal: "aal2" });
  });
  it("defaults to aal1 and null email", () => {
    expect(toSession({ sub: "u1" })).toEqual({ userId: "u1", email: null, aal: "aal1" });
  });
  it("returns null without a subject", () => {
    expect(toSession(null)).toBeNull();
    expect(toSession({ email: "a@b.co" })).toBeNull();
  });
});
