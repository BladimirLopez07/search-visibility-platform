import { createHash } from "node:crypto";
import { headers } from "next/headers";

/** Hash of the client IP for rate-limit keys (never store raw IPs). */
export async function clientIpHash(): Promise<string> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}
