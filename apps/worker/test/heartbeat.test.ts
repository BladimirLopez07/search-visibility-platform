import { describe, expect, it } from "vitest";
import { heartbeat } from "../src/jobs/heartbeat";

describe("heartbeat job", () => {
  it("reports the time it ran", () => {
    const now = new Date("2026-10-02T12:00:00Z");
    expect(heartbeat(now)).toEqual({ ok: true, at: "2026-10-02T12:00:00.000Z" });
  });
});
