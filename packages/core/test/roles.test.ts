import { describe, expect, it } from "vitest";
import { ACTIONS, can, ROLES } from "../src/roles";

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
