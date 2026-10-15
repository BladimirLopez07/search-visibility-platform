import type { LookupAddress } from "node:dns";
import { describe, expect, it } from "vitest";
import { assertUrlAllowed, BlockedAddressError, createGuardedLookup, isAllowedAddress, isBlockedError } from "../src/guard";

describe("isAllowedAddress()", () => {
  it.each(["93.184.216.34", "8.8.8.8", "2606:4700:4700::1111"])("allows public %s", (ip) => {
    expect(isAllowedAddress(ip)).toBe(true);
  });
  it.each([
    "127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1",
    "255.255.255.255", "::1", "::", "fe80::1", "fc00::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "not-an-ip",
    "::7f00:1", "::a9fe:a9fe", "::808:808",
  ])("blocks %s", (ip) => {
    expect(isAllowedAddress(ip)).toBe(false);
  });
  it("allows loopback only when asked (local/CI), never other private ranges", () => {
    expect(isAllowedAddress("127.0.0.1", true)).toBe(true);
    expect(isAllowedAddress("10.0.0.1", true)).toBe(false);
  });
});

describe("assertUrlAllowed()", () => {
  it.each([
    "http://127.0.0.1/", "http://2130706433/", "http://0177.0.0.1/", "http://[::1]/", "http://[::ffff:169.254.169.254]/",
    "http://169.254.169.254/latest/meta-data", "https://user:pw@example.com/", "ftp://example.com/", "https://example.com:8080/",
  ])("blocks %s", (url) => {
    expect(() => assertUrlAllowed(new URL(url))).toThrow(BlockedAddressError);
  });
  it("allows ordinary sites, and localhost only on a listed port", () => {
    expect(() => assertUrlAllowed(new URL("https://example.com/a"))).not.toThrow();
    expect(() => assertUrlAllowed(new URL("http://localhost:4555/"), { allowLoopbackPorts: [4555] })).not.toThrow();
    expect(() => assertUrlAllowed(new URL("http://localhost:4556/"), { allowLoopbackPorts: [4555] })).toThrow(BlockedAddressError);
  });
});

type Result = { err: Error | null; address: unknown; family?: number };
const run = (lookup: ReturnType<typeof createGuardedLookup>, options: { all?: boolean } = { all: true }) =>
  new Promise<Result>((resolve) => lookup("site.test", options, (err, address, family) => resolve({ err, address, family })));
const answers = (...list: LookupAddress[][]) => {
  const queue = [...list];
  return async () => queue.shift() ?? [];
};

describe("createGuardedLookup()", () => {
  it("refuses a hostname that resolves to a private address", async () => {
    const lookup = createGuardedLookup({ resolve: answers([{ address: "10.0.0.5", family: 4 }]) });
    expect((await run(lookup)).err).toBeInstanceOf(BlockedAddressError);
  });

  it("refuses when any answer is private", async () => {
    const lookup = createGuardedLookup({ resolve: answers([{ address: "93.184.216.34", family: 4 }, { address: "127.0.0.1", family: 4 }]) });
    expect((await run(lookup)).err).toBeInstanceOf(BlockedAddressError);
  });

  it("checks every connection again, so a changed DNS answer is caught (rebinding)", async () => {
    const lookup = createGuardedLookup({ resolve: answers([{ address: "93.184.216.34", family: 4 }], [{ address: "169.254.169.254", family: 4 }]) });
    expect((await run(lookup)).err).toBeNull();
    expect((await run(lookup)).err).toBeInstanceOf(BlockedAddressError);
  });

  it("hands back the checked address so the connection uses it", async () => {
    const lookup = createGuardedLookup({ resolve: answers([{ address: "93.184.216.34", family: 4 }]) });
    expect(await run(lookup, {})).toEqual({ err: null, address: "93.184.216.34", family: 4 });
  });

  it("finds a blocked error wrapped as a cause", () => {
    expect(isBlockedError(new Error("connect failed", { cause: new BlockedAddressError("x") }))).toBe(true);
    expect(isBlockedError(new Error("other"))).toBe(false);
  });
});
