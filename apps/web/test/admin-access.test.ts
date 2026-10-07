import { describe, expect, it } from "vitest";
import { adminAccess } from "@/server/admin";

const s = (aal: "aal1" | "aal2") => ({ userId: "u", email: null, aal });

describe("adminAccess()", () => {
  it("hides the admin area from non-admins, whatever their MFA level", () => {
    expect(adminAccess(s("aal1"), false)).toBe("not_found");
    expect(adminAccess(s("aal2"), false)).toBe("not_found");
    expect(adminAccess(null, false)).toBe("sign_in");
  });
  it("requires MFA for admins", () => {
    expect(adminAccess(s("aal1"), true)).toBe("needs_mfa");
    expect(adminAccess(s("aal2"), true)).toBe("ok");
  });
});
