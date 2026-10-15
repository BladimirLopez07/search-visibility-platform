import { createHash } from "node:crypto";
import { headers } from "next/headers";

/** The client's IP, for Turnstile verification only. Never stored. */
export async function clientIp(): Promise<string | null> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
}

/** Hash of the client IP for rate-limit keys (never store raw IPs). */
export async function clientIpHash(): Promise<string> {
  return createHash("sha256")
    .update((await clientIp()) ?? "unknown")
    .digest("hex")
    .slice(0, 32);
}

/** This deployment's origin, for links shown to the signed-in user (e.g. invite links). */
export async function appOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const local = host.startsWith("localhost") || host.startsWith("127.0.0.1");
  const proto = h.get("x-forwarded-proto") ?? (local ? "http" : "https");
  return `${proto}://${host}`;
}
