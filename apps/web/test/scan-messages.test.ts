import { PUBLIC_SCAN_ERRORS } from "@svp/core";
import { describe, expect, it } from "vitest";
import { FORM_MESSAGES, scanErrorMessage } from "@/app/scan/messages";

describe("scan messages", () => {
  it("explain every scan failure in plain language", () => {
    for (const code of PUBLIC_SCAN_ERRORS) {
      const message = scanErrorMessage(code);
      expect(message).not.toMatch(/_/);
      expect(message.length).toBeGreaterThan(15);
    }
  });
  it("fall back for unknown or missing codes", () => {
    expect(scanErrorMessage("weird")).toBe(scanErrorMessage("internal"));
    expect(scanErrorMessage(null)).toBe(scanErrorMessage("internal"));
  });
  it("form messages are plain language", () => {
    for (const m of Object.values(FORM_MESSAGES)) expect(m).not.toMatch(/_/);
  });
});
