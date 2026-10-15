const FILE_EXTENSIONS = /\.(?:jpe?g|png|gif|webp|avif|svg|ico|pdf|zip|gz|mp4|mp3|webm|mov|css|js|json|xml|txt|docx?|xlsx?|pptx?)$/i;

/** Absolute http(s) URL without its fragment, or null. */
export function resolveUrl(href: string, base: string): string | null {
  try {
    const url = new URL(href, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

/** Endpoints that aren't pages: Cloudflare's helpers, the WordPress admin and API, and feeds. */
const SYSTEM_PATHS = /^\/(?:cdn-cgi|wp-admin|wp-json)(?:\/|$)|\/feed\/?$/i;

/** Pages only: no query-string variants (filters, tracking, pagination), no files, no system endpoints. */
export function isCrawlable(input: string): boolean {
  const url = new URL(input);
  return !url.search && !FILE_EXTENSIONS.test(url.pathname) && !SYSTEM_PATHS.test(url.pathname);
}
