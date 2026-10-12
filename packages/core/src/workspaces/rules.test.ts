import { describe, expect, it } from "vitest";
import {
  ACTIONS,
  can,
  checkMemberChange,
  checkSeat,
  generateInviteToken,
  hashInviteToken,
  INVITE_ROLES,
  ROLES,
  seatPlanOf,
  usesSeat,
} from "./rules";

describe("can()", () => {
  it("lets only the owner delete the workspace and manage billing", () => {
    for (const role of ROLES) {
      expect(can(role, "workspace.delete")).toBe(role === "owner");
      expect(can(role, "billing.manage")).toBe(role === "owner");
    }
  });

  it("lets owners and admins apply to production and approve", () => {
    expect(can("owner", "changes.apply.prod")).toBe(true);
    expect(can("admin", "changes.apply.prod")).toBe(true);
    expect(can("admin", "changes.approve")).toBe(true);
    expect(can("editor", "changes.apply.prod")).toBe(false);
    expect(can("editor", "changes.approve")).toBe(false);
  });

  it("lets editors work on non-production only", () => {
    expect(can("editor", "scan.run")).toBe(true);
    expect(can("editor", "fixes.generate")).toBe(true);
    expect(can("editor", "changes.apply.nonprod")).toBe(true);
    expect(can("editor", "rollback.nonprod")).toBe(true);
    expect(can("editor", "rollback.prod")).toBe(false);
    expect(can("editor", "members.manage")).toBe(false);
  });

  it("gives viewers read-only access", () => {
    for (const action of ACTIONS) {
      expect(can("viewer", action)).toBe(action === "view");
    }
  });
});

const FREE = { seats: 1, viewerSeats: false, rolesAndApprovals: false };
const STARTER = { seats: 1, viewerSeats: true, rolesAndApprovals: false };
const PRO = { seats: 3, viewerSeats: true, rolesAndApprovals: true };

describe("usesSeat()", () => {
  it("counts everyone except Viewers on plans with free Viewer seats", () => {
    expect(usesSeat("owner", STARTER)).toBe(true);
    expect(usesSeat("viewer", STARTER)).toBe(false);
    expect(usesSeat("viewer", FREE)).toBe(true);
  });
});

describe("checkSeat()", () => {
  it("Free: the Owner fills the only seat, and Viewers use seats", () => {
    expect(checkSeat("viewer", FREE, 1)).toBe("no_seats");
  });
  it("Starter: Viewers are free; Admin and Editor aren't in the plan", () => {
    expect(checkSeat("viewer", STARTER, 1)).toBe("ok");
    expect(checkSeat("editor", STARTER, 0)).toBe("role_not_in_plan");
    expect(checkSeat("admin", STARTER, 0)).toBe("role_not_in_plan");
  });
  it("Pro: Admins and Editors use seats up to the limit; Viewers stay free", () => {
    expect(checkSeat("editor", PRO, 2)).toBe("ok");
    expect(checkSeat("admin", PRO, 3)).toBe("no_seats");
    expect(checkSeat("viewer", PRO, 3)).toBe("ok");
  });
});

describe("seatPlanOf()", () => {
  it("reads seats and the two features from a plan row", () => {
    expect(
      seatPlanOf({ limits: { seats: 3 }, features: { viewerSeats: true, rolesAndApprovals: true } }),
    ).toEqual(PRO);
  });
});

describe("checkMemberChange()", () => {
  it("needs members.manage", () => {
    expect(checkMemberChange("editor", "viewer", "editor")).toBe("forbidden");
    expect(checkMemberChange("viewer", "viewer", null)).toBe("forbidden");
  });
  it("only an Owner can change or remove an Owner", () => {
    expect(checkMemberChange("admin", "owner", null)).toBe("owner_only");
    expect(checkMemberChange("admin", "owner", "admin")).toBe("owner_only");
    expect(checkMemberChange("owner", "owner", "admin")).toBe("ok");
  });
  it("Admins manage everyone else, including other Admins", () => {
    expect(checkMemberChange("admin", "editor", "viewer")).toBe("ok");
    expect(checkMemberChange("admin", "admin", null)).toBe("ok");
  });
});

describe("invite tokens", () => {
  it("are 256-bit, URL-safe, and different every time", () => {
    const t = generateInviteToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateInviteToken()).not.toBe(t);
  });
  it("hash to a stable SHA-256 hex string", () => {
    expect(hashInviteToken("abc")).toBe(hashInviteToken("abc"));
    expect(hashInviteToken("abc")).toMatch(/^[0-9a-f]{64}$/);
  });
  it("never offer the Owner role", () => {
    expect(INVITE_ROLES).toEqual(["admin", "editor", "viewer"]);
  });
});
