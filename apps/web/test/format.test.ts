import { describe, expect, it } from "vitest";
import { maskEmail } from "@/lib/format";

describe("maskEmail()", () => {
  it("keeps the domain and the first two characters", () => {
    expect(maskEmail("jordan@agency.com")).toBe("jo•••@agency.com");
    expect(maskEmail("a@b.co")).toBe("a•••@b.co");
  });
  it("hides anything that isn't an email", () => {
    expect(maskEmail("nope")).toBe("•••");
  });
});
