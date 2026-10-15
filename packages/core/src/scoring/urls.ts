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

/** Pages that mostly list other pages: categories, tags, authors, pagination, date archives, blog indexes, store categories. */
const LISTING_PATH = /\/(?:category|categories|product-category|tag|tags|topics?|author|authors|archives?)\/|\/collections\/[^/]+\/?$|^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?shop\/?$|\/page\/\d+\/?$|\/\d{4}(?:\/\d{2}){0,2}\/?$|^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:blog|news|articles|noticias)\/?$/i;
export function isListingUrl(input: string): boolean {
  try {
    return LISTING_PATH.test(new URL(input).pathname);
  } catch {
    return false;
  }
}
