const bareHost = (host: string) => host.toLowerCase().replace(/^www\./, "");

/** Comparison key for "the same page": no scheme, no www, no fragment, no trailing slash. Throws on invalid URLs. */
export function urlKey(input: string): string {
  const url = new URL(input);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  return `${bareHost(url.hostname)}${url.port ? `:${url.port}` : ""}${path}${url.search}`;
}

/** Same site = same host, with www and the apex treated as one. */
export function sameSite(a: string, b: string): boolean {
  try {
    return bareHost(new URL(a).hostname) === bareHost(new URL(b).hostname) && new URL(a).port === new URL(b).port;
  } catch {
    return false;
  }
}
