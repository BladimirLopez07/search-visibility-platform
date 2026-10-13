import { describe, expect, it } from "vitest";
import { isPublicScanError, isPublicScanExpired, loopbackPortsFromEnv, normalizeScanOrigin } from "./rules";

describe("normalizeScanOrigin()", () => {
  it("adds https when missing and keeps only the origin", () => {
    expect(normalizeScanOrigin("example.com")).toBe("https://example.com");
    expect(normalizeScanOrigin("  HTTP://Example.COM/about?x=1#top ")).toBe("http://example.com");
    expect(normalizeScanOrigin("https://www.example.co.uk:443/")).toBe("https://www.example.co.uk");
  });

  it("refuses anything that can't be a public website", () => {
    const bad = [
      "",
      "ftp://example.com",
      "javascript:alert(1)",
      "https://user:pw@example.com",
      "http://127.0.0.1",
      "http://2130706433",
      "http://0x7f.1",
      "http://[::1]",
      "http://localhost",
      "http://intranet",
      "https://example.com:8443",
      `https://${"a".repeat(250)}.com`,
      "x".repeat(3000),
    ];
    for (const input of bad) expect(normalizeScanOrigin(input), input).toBeNull();
  });

  it("allows localhost only on listed ports (local and CI)", () => {
    expect(normalizeScanOrigin("http://localhost:4555")).toBeNull();
    expect(normalizeScanOrigin("http://localhost:4555", { allowLoopbackPorts: [4555] })).toBe("http://localhost:4555");
    expect(normalizeScanOrigin("http://localhost:4556", { allowLoopbackPorts: [4555] })).toBeNull();
  });
});

describe("loopbackPortsFromEnv()", () => {
  it("reads ports only in the local stage", () => {
    expect(loopbackPortsFromEnv("local", "4555, 4556,x,70000")).toEqual([4555, 4556]);
    expect(loopbackPortsFromEnv("staging", "4555")).toEqual([]);
    expect(loopbackPortsFromEnv(undefined, "4555")).toEqual([]);
    expect(loopbackPortsFromEnv("local", undefined)).toEqual([]);
  });
});

describe("isPublicScanError() and isPublicScanExpired()", () => {
  it("recognizes error codes", () => {
    expect(isPublicScanError("timeout")).toBe(true);
    expect(isPublicScanError("nope")).toBe(false);
  });
  it("expires results after 30 days", () => {
    const now = new Date("2026-10-31T00:00:00Z");
    expect(isPublicScanExpired(new Date("2026-10-02T00:00:00Z"), now)).toBe(false);
    expect(isPublicScanExpired(new Date("2026-09-30T00:00:00Z"), now)).toBe(true);
  });
});
