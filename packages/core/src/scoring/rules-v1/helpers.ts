import { isOrganizationType, type PageFacts } from "../facts";
import { isListingUrl } from "../urls";
import type { Outcome, PageCheck, SiteCheck } from "../types";

export const pass = (finding: string): Outcome => ({ value: 1, finding });
export const fail = (finding: string): Outcome => ({ value: 0, finding });
export const partial = (value: number, finding: string): Outcome => ({ value: Math.max(0, Math.min(1, value)), finding });
export const na = (finding: string): Outcome => ({ value: null, finding });

export const pageCheck = (c: Omit<PageCheck, "scope">): PageCheck => ({ scope: "page", ...c });
export const siteCheck = (c: Omit<SiteCheck, "scope">): SiteCheck => ({ scope: "site", ...c });

export const quote = (s: string, max = 70) => `"${s.length > max ? `${s.slice(0, max - 1)}…` : s}"`;
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Checks about depth of content don't apply to short pages (contact, thank-you, legal). */
export const LONG_FORM_WORDS = 300;

const ARTICLE_TYPES = ["Article", "BlogPosting", "NewsArticle", "TechArticle", "Report"];
const PAGE_TYPES = [...ARTICLE_TYPES, "WebPage", "AboutPage", "ContactPage", "CollectionPage", "ItemPage", "ProfilePage", "FAQPage", "SearchResultsPage"];
/**
 * Structured data that names the page's type wins over og:type: Yoast sets og:type "article" on every WordPress page.
 * Without it, og:type "article" counts only with a publish date, since some themes tag every page "article".
 */
export const isArticle = (p: PageFacts) =>
  p.jsonLd.types.some((t) => PAGE_TYPES.includes(t))
    ? p.jsonLd.types.some((t) => ARTICLE_TYPES.includes(t))
    : p.ogType === "article" && p.published !== null;

const MEANINGFUL_TYPES = [
  ...ARTICLE_TYPES,
  "Product", "Organization", "LocalBusiness", "BreadcrumbList", "Service", "FAQPage", "WebPage", "WebSite", "AboutPage",
  "ContactPage", "CollectionPage", "ItemPage", "Event", "Recipe", "Course", "SoftwareApplication", "Person",
];
export const isMeaningfulType = (t: string) => MEANINGFUL_TYPES.includes(t) || isOrganizationType(t);

/** Pages that list other pages (archives, blog indexes): content-depth checks don't apply to them. */
export const isListing = (p: PageFacts) =>
  !isArticle(p) && (isListingUrl(p.finalUrl) || p.jsonLd.types.some((t) => t === "CollectionPage" || t === "SearchResultsPage"));
export const LISTING = "Lists other pages";
