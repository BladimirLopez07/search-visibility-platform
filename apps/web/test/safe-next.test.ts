import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/safe-next";

describe("safeNext()", () => {
  it("keeps same-site paths", () => {
    expect(safeNext("/admin/codes")).toBe("/admin/codes");
    expect(safeNext("/app/plans?tab=1")).toBe("/app/plans?tab=1");
    expect(safeNext("/app/settings/security?next=%2Fadmin%2Fcodes#mfa")).toBe("/app/settings/security?next=%2Fadmin%2Fcodes#mfa");
  });
  it("rejects anything that could leave the site", () => {
    for (const bad of [
      "https://evil.test",
      "//evil.test",
      "/\\evil.test",
      "javascript:alert(1)",
      "",
      null,
      undefined,
      // URL parsers drop tab/newline, turning these into //evil.test
      "/\t/evil.test",
      "/\n/evil.test",
      "/\r/evil.test",
      "/\t\\evil.test",
    ]) {
      expect(safeNext(bad)).toBe("/app");
    }
  });
});
