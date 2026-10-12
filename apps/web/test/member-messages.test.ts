import { describe, expect, it } from "vitest";
import { memberErrorMessage } from "@/app/app/settings/members/messages";
import { inviteErrorMessage } from "@/app/invite/[token]/messages";

const plain = (msg: string) => {
  expect(msg).not.toMatch(/_/);
  expect(msg.length).toBeGreaterThan(10);
};

describe("member and invite messages", () => {
  it("map every service error code to plain language", () => {
    for (const code of ["forbidden", "owner_only", "last_owner", "no_seats", "role_not_in_plan", "already_member", "already_invited", "invalid_role", "not_found"]) {
      plain(memberErrorMessage(code));
    }
    for (const code of ["invalid_invite", "invite_used", "invite_expired", "wrong_email"]) plain(inviteErrorMessage(code));
  });
  it("fall back for unknown codes", () => {
    expect(memberErrorMessage("weird")).toBe("Something went wrong. Try again.");
    expect(inviteErrorMessage("weird")).toBe("Something went wrong. Try again.");
  });
});
