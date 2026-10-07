import { describe, expect, it } from "vitest";
import { FREE_PLAN_ID, PLANS, resolveActivePlanId, withinLimit } from "../src/plans";

const now = new Date("2026-10-02T12:00:00Z");
const days = (n: number) => new Date(now.getTime() + n * 86_400_000);

describe("PLANS", () => {
  it("defines free, starter, pro, agency in rank order", () => {
    expect(PLANS.map((p) => p.id)).toEqual(["free", "starter", "pro", "agency"]);
    expect(PLANS.map((p) => p.rank)).toEqual([0, 1, 2, 3]);
  });

  it("gives Free no AI and no push", () => {
    const free = PLANS.find((p) => p.id === FREE_PLAN_ID)!;
    expect(free.limits.aiCreditsPerMonth).toBe(0);
    expect(free.features.push).toBe(false);
  });
});

describe("resolveActivePlanId()", () => {
  it("returns free when there are no entitlements", () => {
    expect(resolveActivePlanId([], now)).toBe("free");
  });

  it("ignores entitlements that have not started or have ended", () => {
    expect(
      resolveActivePlanId(
        [
          { planId: "pro", startsAt: days(1), endsAt: days(30) },
          { planId: "agency", startsAt: days(-30), endsAt: days(-1) },
        ],
        now,
      ),
    ).toBe("free");
  });

  it("treats endsAt exactly now as ended", () => {
    expect(resolveActivePlanId([{ planId: "pro", startsAt: days(-1), endsAt: now }], now)).toBe("free");
  });

  it("supports open-ended entitlements", () => {
    expect(resolveActivePlanId([{ planId: "starter", startsAt: days(-1), endsAt: null }], now)).toBe("starter");
  });

  it("picks the highest-ranked active plan", () => {
    expect(
      resolveActivePlanId(
        [
          { planId: "agency", startsAt: days(-10), endsAt: days(10) },
          { planId: "starter", startsAt: days(-1), endsAt: days(90) },
        ],
        now,
      ),
    ).toBe("agency");
  });

  it("ignores unknown plan ids", () => {
    expect(resolveActivePlanId([{ planId: "legacy", startsAt: days(-1), endsAt: null }], now)).toBe("free");
  });
});

describe("withinLimit()", () => {
  it("allows adding while current count is below the limit", () => {
    expect(withinLimit(5, 4)).toBe(true);
    expect(withinLimit(5, 5)).toBe(false);
    expect(withinLimit(0, 0)).toBe(false);
  });
});
