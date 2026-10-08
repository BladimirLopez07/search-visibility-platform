import { describe, expect, it } from "vitest";
import { redeemErrorMessage } from "@/app/app/plans/messages";

describe("redeemErrorMessage()", () => {
  it("maps every service error code to plain language", () => {
    for (const code of ["invalid_code", "code_revoked", "code_expired", "code_used_up", "already_redeemed", "forbidden"]) {
      const msg = redeemErrorMessage(code);
      expect(msg).not.toMatch(/_/);
      expect(msg.length).toBeGreaterThan(10);
    }
  });
  it("falls back for unknown codes", () => {
    expect(redeemErrorMessage("weird")).toBe("Something went wrong. Try again.");
  });
});
