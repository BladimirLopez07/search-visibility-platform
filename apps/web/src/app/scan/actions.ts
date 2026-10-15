"use server";
import { normalizeScanOrigin, PUBLIC_SCAN_TURNSTILE_ACTION, RULES_V1 } from "@svp/core";
import { consumeRateLimit, createPublicScan, failPublicScan, findRecentPublicScan } from "@svp/db";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { scanLoopbackPorts, turnstileSecretKey, turnstileStrict } from "@/server/env";
import { enqueuePublicScan } from "@/server/queue";
import { clientIp, clientIpHash, requestHostname } from "@/server/request";
import { getSession } from "@/server/session";
import { verifyTurnstile } from "@/server/turnstile";
import { FORM_MESSAGES } from "./messages";

/** `url` echoes what was typed so the field keeps it after an error. */
export type ScanFormState = { message?: string; url?: string };

export async function startPublicScanAction(_prev: ScanFormState, formData: FormData): Promise<ScanFormState> {
  const session = await getSession();
  const typed = String(formData.get("url") ?? "").slice(0, 2048);

  // Signed-out visitors prove they're human; signed-in users are limited by account instead.
  if (!session) {
    const expect = turnstileStrict() ? { hostname: await requestHostname(), action: PUBLIC_SCAN_TURNSTILE_ACTION } : undefined;
    const human = await verifyTurnstile(String(formData.get("turnstileToken") ?? ""), await clientIp(), { secret: turnstileSecretKey(), expect });
    if (!human) return { message: FORM_MESSAGES.captcha, url: typed };
  }

  const origin = normalizeScanOrigin(typed, { allowLoopbackPorts: scanLoopbackPorts() });
  if (!origin) return { message: FORM_MESSAGES.invalid_url, url: typed };

  const db = getDb();
  // A recent finished scan of the same site is reused and doesn't count against the limit.
  const recent = await findRecentPublicScan(db, origin, RULES_V1.version);
  if (recent) redirect(`/scan/${recent.id}`);

  const ipHash = session ? null : await clientIpHash();
  const limit = await consumeRateLimit(
    db,
    session ? { key: `public-scan:user:${session.userId}`, limit: 20, windowSeconds: 3600 } : { key: `public-scan:ip:${ipHash}`, limit: 5, windowSeconds: 3600 },
  );
  if (!limit.allowed) return { message: FORM_MESSAGES.rate_limited, url: typed };

  const { id } = await createPublicScan(db, { origin, ipHash, userId: session?.userId ?? null, scoringVersion: RULES_V1.version });
  try {
    await enqueuePublicScan(id);
  } catch (error) {
    console.error("enqueue public scan failed", error);
    await failPublicScan(db, id, "internal");
    return { message: FORM_MESSAGES.unavailable, url: typed };
  }
  redirect(`/scan/${id}`);
}
