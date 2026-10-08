const PROBE_ORIGIN = "http://same-site.invalid";

/**
 * Only same-site absolute paths; everything else falls back to /app (prevents open redirects).
 * Checks the parsed URL, not the raw string: URL parsers drop tab/newline, so "/\t/evil.com" would become "//evil.com".
 */
export function safeNext(value: string | null | undefined, fallback = "/app"): string {
  if (!value || !value.startsWith("/") || /[\x00-\x1F\x7F\\]/.test(value)) return fallback;
  let url: URL;
  try {
    url = new URL(value, PROBE_ORIGIN);
  } catch {
    return fallback;
  }
  if (url.origin !== PROBE_ORIGIN) return fallback;
  return url.pathname + url.search + url.hash;
}
