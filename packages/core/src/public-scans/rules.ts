/** Public (anonymous) light scans: REQUIREMENTS task 2, spec 2A §6. */
/** Our crawler's robots.txt user-agent token. Site owners block us with "User-agent: SVPBot". */
export const CRAWLER_BOT = "SVPBot";
export const PUBLIC_SCAN_QUEUE = "public-scan";
export const PUBLIC_SCAN_MAINTENANCE_QUEUE = "public-scan-maintenance";
/** Turnstile `action` the scan form's widget sends; the server checks it in staging and production. */
export const PUBLIC_SCAN_TURNSTILE_ACTION = "public-scan";
export const PUBLIC_SCAN_PAGE_CAP = 10;
/** Crawl time budget; keeps a public scan under ~30 s end to end. */
export const PUBLIC_SCAN_BUDGET_MS = 25_000;
export const PUBLIC_SCAN_RETENTION_DAYS = 30;
export const PUBLIC_SCAN_REUSE_MINUTES = 60;
export const PUBLIC_SCAN_STUCK_MINUTES = 3;

/** `blocked_by_site`: the site's firewall refused our crawler (401/403/429 on the homepage). */
export const PUBLIC_SCAN_ERRORS = ["unreachable", "blocked_by_site", "blocked_address", "robots_disallowed", "not_html", "timeout", "internal"] as const;
export type PublicScanError = (typeof PUBLIC_SCAN_ERRORS)[number];
export const isPublicScanError = (value: string): value is PublicScanError => (PUBLIC_SCAN_ERRORS as readonly string[]).includes(value);

export const isPublicScanExpired = (createdAt: Date, now: Date = new Date()) =>
  now.getTime() - createdAt.getTime() > PUBLIC_SCAN_RETENTION_DAYS * 86_400_000;

export type OriginOptions = { allowLoopbackPorts?: readonly number[] };

const IPV4_LITERAL = /^\d{1,3}(?:\.\d{1,3}){3}$/;

/**
 * What a visitor typed → the origin we scan ("https://example.com"), or null when it can't be a public website.
 * The URL parser turns decimal, octal, and hex IPv4 forms into dotted IPv4, so one literal check covers them.
 */
export function normalizeScanOrigin(input: string, opts: OriginOptions = {}): string | null {
  const raw = input.trim();
  if (!raw || raw.length > 2048) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (!host || host.length > 253 || host.startsWith("[") || IPV4_LITERAL.test(host)) return null;
  if (host === "localhost") {
    return url.port && opts.allowLoopbackPorts?.includes(Number(url.port)) ? url.origin : null;
  }
  if (url.port || !host.includes(".")) return null;
  return url.origin;
}

/** Loopback scanning is for local development and CI only (e2e fixture site). */
export function loopbackPortsFromEnv(stage: string | undefined, value: string | undefined): number[] {
  if (stage !== "local" || !value) return [];
  return value
    .split(",")
    .map((p) => Number(p.trim()))
    .filter((p) => Number.isInteger(p) && p > 0 && p < 65_536);
}
