import type { LookupAddress } from "node:dns";
import { lookup as dnsLookup } from "node:dns/promises";
import ipaddr from "ipaddr.js";

export class BlockedAddressError extends Error {
  constructor(what: string) {
    super(`Address not allowed: ${what}`);
    this.name = "BlockedAddressError";
  }
}

export type Resolver = (hostname: string) => Promise<LookupAddress[]>;
export type GuardOptions = {
  /** Local development and CI only (e2e fixture site). Empty in staging and production. */
  allowLoopbackPorts?: readonly number[];
  /** Injected in tests. */
  resolve?: Resolver;
};

const defaultResolve: Resolver = (hostname) => dnsLookup(hostname, { all: true, verbatim: true });
// Deprecated IPv4-compatible IPv6 (::a.b.c.d): never a real public address, and it can carry a private IPv4.
const IPV4_COMPATIBLE = ipaddr.parseCIDR("::/96");
const loopbackAllowed = (opts: GuardOptions) => (opts.allowLoopbackPorts?.length ?? 0) > 0;

/** Only globally routable unicast addresses; IPv4-mapped IPv6 is judged as the IPv4 it carries. */
export function isAllowedAddress(ip: string, allowLoopback = false): boolean {
  if (!ipaddr.isValid(ip)) return false;
  let addr = ipaddr.parse(ip);
  if (addr.kind() === "ipv6" && (addr as ipaddr.IPv6).isIPv4MappedAddress()) addr = (addr as ipaddr.IPv6).toIPv4Address();
  const range = addr.range();
  if (addr.kind() === "ipv6" && range === "unicast" && (addr as ipaddr.IPv6).match(IPV4_COMPATIBLE)) return false;
  return range === "unicast" || (allowLoopback && range === "loopback");
}

/** Scheme, credentials, port, and IP-literal checks. Hostnames are checked at connect time by the lookup. */
export function assertUrlAllowed(url: URL, opts: GuardOptions = {}): void {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new BlockedAddressError(url.protocol);
  if (url.username || url.password) throw new BlockedAddressError("credentials in URL");
  if (url.port && !opts.allowLoopbackPorts?.includes(Number(url.port))) throw new BlockedAddressError(`port ${url.port}`);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (ipaddr.isValid(host) && !isAllowedAddress(host, loopbackAllowed(opts))) throw new BlockedAddressError(host);
}

type LookupCallback = (err: Error | null, address: string | LookupAddress[], family?: number) => void;

/** For undici's `connect.lookup`: resolve once, refuse any private answer, connect to what was checked. */
export function createGuardedLookup(opts: GuardOptions = {}) {
  const resolve = opts.resolve ?? defaultResolve;
  const allowLoopback = loopbackAllowed(opts);
  return (hostname: string, options: { all?: boolean } | undefined, callback: LookupCallback): void => {
    resolve(hostname)
      .then((addresses) => {
        if (addresses.length === 0) throw Object.assign(new Error(`No address for ${hostname}`), { code: "ENOTFOUND" });
        const bad = addresses.find((a) => !isAllowedAddress(a.address, allowLoopback));
        if (bad) throw new BlockedAddressError(`${hostname} → ${bad.address}`);
        if (options?.all) callback(null, addresses);
        else callback(null, addresses[0]!.address, addresses[0]!.family);
      })
      .catch((err: Error) => callback(err, ""));
  };
}

export function isBlockedError(e: unknown): boolean {
  let cur: unknown = e;
  for (let i = 0; cur && i < 5; i++) {
    if (cur instanceof BlockedAddressError) return true;
    cur = (cur as { cause?: unknown }).cause;
  }
  return false;
}
