const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Server-side check of a Turnstile token (single use). Any error counts as a failed check. */
export async function verifyTurnstile(
  token: string,
  remoteIp: string | null,
  { secret, fetchImpl = fetch }: { secret: string; fetchImpl?: (url: string, init: RequestInit) => Promise<Response> },
): Promise<boolean> {
  if (!token || token.length > 2048) return false;
  const body = new URLSearchParams({ secret, response: token });
  if (remoteIp) body.set("remoteip", remoteIp);
  try {
    const res = await fetchImpl(SITEVERIFY, { method: "POST", body, signal: AbortSignal.timeout(5_000) });
    const data = (await res.json()) as { success?: unknown };
    return data.success === true;
  } catch {
    return false;
  }
}
