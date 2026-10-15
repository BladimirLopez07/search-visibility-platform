import { createHash } from "node:crypto";
import { headers } from "next/headers";

/**
 * The client's IP, for Turnstile and rate-limit keys only. Never stored raw.
 * Vercel sets x-vercel-forwarded-for itself and overwrites client-sent x-forwarded-for, so neither can be spoofed there;
 * x-vercel-forwarded-for stays right even if another proxy is ever put in front of Vercel. Other hosts: revisit.
 */
export async function clientIp(): Promise<string | null> {
  const h = await headers();
  const forwarded = h.get("x-vercel-forwarded-for") ?? h.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
}

/** The hostname (no port) this request was sent to; Vercel only routes our own domains here. */
export async function requestHostname(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  try {
    return new URL(`http://${host}`).hostname;
  } catch {
    return "";
  }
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
