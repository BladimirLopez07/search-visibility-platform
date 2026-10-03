import { describe, expect, it } from "vitest";
import {
  accessCodeHint,
  generateAccessCode,
  hashAccessCode,
  normalizeAccessCode,
} from "../src/access-codes";

describe("access codes", () => {
  it("generates SVP-prefixed codes in 7 groups of 4", () => {
    expect(generateAccessCode()).toMatch(/^SVP(-[0-9A-HJKMNP-TV-Z]{4}){7}$/);
  });

  it("generates unique codes", () => {
    const codes = new Set(Array.from({ length: 1000 }, generateAccessCode));
    expect(codes.size).toBe(1000);
  });

  it("normalizes a generated code to its 28-char body", () => {
    const code = generateAccessCode();
    const body = normalizeAccessCode(code);
    expect(body).toHaveLength(28);
    expect(code.replaceAll("-", "").slice(3)).toBe(body);
  });

  it("accepts lowercase, spaces, and missing prefix", () => {
    const code = generateAccessCode();
    const body = normalizeAccessCode(code)!;
    expect(normalizeAccessCode(` ${code.toLowerCase()} `)).toBe(body);
    expect(normalizeAccessCode(body.match(/.{4}/g)!.join(" "))).toBe(body);
  });

  it("maps ambiguous characters (I, L -> 1; O -> 0)", () => {
    const body = "0".repeat(27) + "1";
    expect(normalizeAccessCode("O".repeat(27) + "I")).toBe(body);
    expect(normalizeAccessCode("o".repeat(27) + "l")).toBe(body);
  });

  it("rejects wrong lengths and invalid characters", () => {
    expect(normalizeAccessCode("SVP-1234")).toBeNull();
    expect(normalizeAccessCode("U".repeat(28))).toBeNull();
    expect(normalizeAccessCode("")).toBeNull();
  });

  it("hashes deterministically to 64 hex chars", () => {
    const body = normalizeAccessCode(generateAccessCode())!;
    expect(hashAccessCode(body)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashAccessCode(body)).toBe(hashAccessCode(body));
  });

  it("shows only the first 4 chars as a hint", () => {
    expect(accessCodeHint("ABCD" + "0".repeat(24))).toBe("SVP-ABCD…");
  });
});
