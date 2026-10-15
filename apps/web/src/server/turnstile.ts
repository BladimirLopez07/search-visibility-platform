const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

type Siteverify = { success?: unknown; hostname?: unknown; action?: unknown; metadata?: { result_with_testing_key?: unknown } };

/**
 * Server-side check of a Turnstile token (single use). Any error counts as a failed check.
 * With `expect` (staging and production) the token must have been issued on this host for this action,
 * and results from Cloudflare's testing keys are refused. Without it (local and CI) the testing keys work.
 */
export async function verifyTurnstile(
  token: string,
  remoteIp: string | null,
  {
    secret,
    expect,
    fetchImpl = fetch,
  }: {
    secret: string;
    expect?: { hostname: string; action: string };
    fetchImpl?: (url: string, init: RequestInit) => Promise<Response>;
  },
): Promise<boolean> {
  if (!token || token.length > 2048) return false;
  const body = new URLSearchParams({ secret, response: token });
  if (remoteIp) body.set("remoteip", remoteIp);
  try {
    const res = await fetchImpl(SITEVERIFY, { method: "POST", body, signal: AbortSignal.timeout(5_000) });
    const data = (await res.json()) as Siteverify;
    if (data.success !== true) return false;
    if (!expect) return true;
    return data.hostname === expect.hostname && data.action === expect.action && data.metadata?.result_with_testing_key !== true;
  } catch {
    return false;
  }
}
