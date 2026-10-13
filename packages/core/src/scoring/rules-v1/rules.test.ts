import { describe, expect, it } from "vitest";
import { RULES_V1 } from "./index";

const RANGES = { established: [2, 10], likely: [2, 5], emerging: [0, 1], info: [0, 0] } as const;

describe("RULES_V1", () => {
  it("is version v1 with unique ids and complete explanations", () => {
    expect(RULES_V1.version).toBe("v1");
    const ids = RULES_V1.checks.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of RULES_V1.checks) {
      expect(c.id.startsWith(`${c.family}.`), c.id).toBe(true);
      expect(c.title.length, c.id).toBeGreaterThan(5);
      expect(c.why.length, c.id).toBeGreaterThan(20);
      expect(c.fix.length, c.id).toBeGreaterThan(10);
    }
  });

  it("keeps every weight inside its evidence tier's range (blockers carry no weight)", () => {
    for (const c of RULES_V1.checks) {
      if (c.scope === "page" && c.blocker) {
        expect(c.weight, c.id).toBe(0);
        continue;
      }
      const [min, max] = RANGES[c.tier];
      expect(c.weight, c.id).toBeGreaterThanOrEqual(min);
      expect(c.weight, c.id).toBeLessThanOrEqual(max);
      expect(c.severity === null, c.id).toBe(c.tier === "info");
    }
  });

  it("covers all three families and the three blockers", () => {
    const families = new Set(RULES_V1.checks.map((c) => c.family));
    expect([...families].sort()).toEqual(["aeo", "geo", "seo"]);
    expect(RULES_V1.checks.filter((c) => c.scope === "page" && c.blocker).map((c) => c.id)).toEqual(["seo.status_ok", "seo.indexable", "seo.googlebot_allowed"]);
    expect(RULES_V1.checks).toHaveLength(32);
  });
});
