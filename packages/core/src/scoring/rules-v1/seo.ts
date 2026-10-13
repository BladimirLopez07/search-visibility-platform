import { urlKey } from "../urls";
import type { Check } from "../types";
import { fail, na, pageCheck, partial, pass, plural, quote, siteCheck } from "./helpers";

const sameUrl = (a: string, b: string) => {
  try {
    return urlKey(a) === urlKey(b);
  } catch {
    return false;
  }
};
const sameOrigin = (a: string, b: string) => {
  try {
    return new URL(a).hostname.replace(/^www\./, "") === new URL(b).hostname.replace(/^www\./, "");
  } catch {
    return false;
  }
};

export const SEO_CHECKS: readonly Check[] = [
  pageCheck({
    id: "seo.status_ok", family: "seo", tier: "established", weight: 0, severity: "critical", blocker: true,
    title: "Page doesn't load",
    why: "Search engines and AI crawlers can only use pages that load successfully.",
    fix: "Fix the error or redirect the address to a working page.",
    evaluate: ({ page }) => (page.status === 200 ? pass("Responds 200") : fail(page.status === 0 ? "Didn't respond" : `Responds ${page.status}`)),
  }),
  pageCheck({
    id: "seo.indexable", family: "seo", tier: "established", weight: 0, severity: "critical", blocker: true,
    title: "Page is hidden from search (noindex)",
    why: "A noindex tag tells Google and other engines to leave the page out of results, including AI answers.",
    fix: "Remove the noindex robots tag (or X-Robots-Tag header) if this page should be found.",
    evaluate: ({ page }) => (page.noindex ? fail("Marked noindex") : pass("Indexable")),
  }),
  pageCheck({
    id: "seo.googlebot_allowed", family: "seo", tier: "established", weight: 0, severity: "critical", blocker: true,
    title: "robots.txt blocks Google from the page",
    why: "Google can't read a page its crawler is told not to visit, so it can't rank or cite it.",
    fix: "Remove the Disallow rule in robots.txt that covers this page.",
    evaluate: ({ page }) => (page.googlebotAllowed ? pass("Googlebot allowed") : fail("robots.txt blocks Googlebot from this page")),
  }),
  siteCheck({
    id: "seo.https", family: "seo", tier: "established", weight: 6, severity: "critical",
    title: "Site isn't served over HTTPS",
    why: "HTTPS is a Google ranking signal and browsers warn visitors about insecure pages.",
    fix: "Install a TLS certificate and redirect every http:// address to https://.",
    evaluate: ({ site }) => (site.https ? pass("Served over HTTPS") : fail("Served over plain HTTP")),
  }),
  siteCheck({
    id: "seo.sitemap", family: "seo", tier: "established", weight: 4, severity: "warning",
    title: "No XML sitemap",
    why: "A sitemap tells search engines which pages exist, so new and deep pages are found faster.",
    fix: "Publish a sitemap (most SEO plugins do it) and list it in robots.txt.",
    evaluate: ({ site }) => (site.sitemap.found ? pass(`Sitemap lists ${plural(site.sitemap.urlCount, "URL")}`) : fail("No XML sitemap found in robots.txt or at /sitemap.xml")),
  }),
  pageCheck({
    id: "seo.canonical", family: "seo", tier: "established", weight: 5, severity: "warning",
    title: "Canonical tag missing or pointing somewhere odd",
    why: "The canonical tag tells engines which address is the main copy of a page, so ranking signals aren't split.",
    fix: "Add <link rel=\"canonical\"> with the page's own full address (SEO plugins do this).",
    evaluate: ({ page, pages }) => {
      const c = page.canonical;
      if (!c) return fail("No canonical tag");
      if (!sameOrigin(c, page.finalUrl)) return partial(0.5, `Canonical points to another site: ${c}`);
      const target = pages.find((p) => p !== page && (sameUrl(p.finalUrl, c) || sameUrl(p.url, c)));
      if (target && (target.status !== 200 || target.noindex)) return fail(`Canonical points to a page that can't be indexed: ${c}`);
      return pass(sameUrl(c, page.finalUrl) ? "Canonical points to itself" : `Canonical points to ${c}`);
    },
  }),
  pageCheck({
    id: "seo.in_sitemap", family: "seo", tier: "established", weight: 3, severity: "notice",
    title: "Page missing from the sitemap",
    why: "Pages left out of the sitemap are found later, or not at all, when few links point to them.",
    fix: "Include the page in your sitemap (check your SEO plugin's sitemap settings).",
    evaluate: ({ page }) => (page.inSitemap === null ? na("No sitemap") : page.inSitemap ? pass("Listed in the sitemap") : fail("Not listed in the sitemap")),
  }),
  pageCheck({
    id: "seo.title_present", family: "seo", tier: "established", weight: 8, severity: "critical",
    title: "Page has no title",
    why: "The title is the headline shown in search results and one of the strongest on-page signals.",
    fix: "Give every page a unique, descriptive <title>.",
    evaluate: ({ page }) => (page.title ? pass(`Title: ${quote(page.title)}`) : fail("No title")),
  }),
  pageCheck({
    id: "seo.title_length", family: "seo", tier: "established", weight: 3, severity: "notice",
    title: "Title too short or too long",
    why: "Very short titles say little; long ones get cut off in search results.",
    fix: "Aim for 15–65 characters with the main topic first.",
    evaluate: ({ page }) => {
      if (!page.title) return na("No title");
      const len = page.title.length;
      return len >= 15 && len <= 65 ? pass(`Title is ${len} characters`) : partial(0.5, `Title is ${len} characters (aim for 15–65)`);
    },
  }),
  pageCheck({
    id: "seo.title_unique", family: "seo", tier: "established", weight: 4, severity: "warning",
    title: "Several pages share the same title",
    why: "Duplicate titles make pages compete with each other and confuse which one should rank.",
    fix: "Write a distinct title for each page.",
    evaluate: ({ page, pages }) => {
      if (!page.title) return na("No title");
      const titled = pages.filter((p) => p.status === 200 && p.title);
      if (titled.length < 2) return na("Only one page scanned");
      const key = page.title.trim().toLowerCase();
      const dupes = titled.filter((p) => p !== page && p.title!.trim().toLowerCase() === key).length;
      return dupes === 0 ? pass("Unique title") : fail(`Same title as ${plural(dupes, "other page")}`);
    },
  }),
  pageCheck({
    id: "seo.meta_description", family: "seo", tier: "likely", weight: 4, severity: "warning",
    title: "Meta description missing or the wrong length",
    why: "The meta description is often the snippet under your result; a good one earns more clicks.",
    fix: "Write a 50–160 character summary that answers why someone should open the page.",
    evaluate: ({ page }) => {
      const d = page.metaDescription;
      if (!d) return fail("No meta description");
      return d.length >= 50 && d.length <= 160 ? pass(`${d.length} characters`) : partial(0.5, `Meta description is ${d.length} characters (aim for 50–160)`);
    },
  }),
  pageCheck({
    id: "seo.h1_single", family: "seo", tier: "established", weight: 5, severity: "warning",
    title: "Page needs exactly one H1 heading",
    why: "The H1 tells readers and engines what the page is about; none or several blurs that.",
    fix: "Use one H1 for the page's main topic and H2–H6 for sections.",
    evaluate: ({ page }) => {
      const h1 = page.headings.filter((h) => h.level === 1);
      if (h1.length === 0) return fail("No H1");
      return h1.length === 1 ? pass(`H1: ${quote(h1[0]!.text)}`) : partial(0.5, `${h1.length} H1 headings`);
    },
  }),
  pageCheck({
    id: "seo.heading_order", family: "seo", tier: "established", weight: 2, severity: "notice",
    title: "Heading levels skip",
    why: "Skipped levels (H1 → H3) break the outline that engines and screen readers rely on.",
    fix: "Nest headings in order: H2 under H1, H3 under H2.",
    evaluate: ({ page }) => {
      if (page.headings.length === 0) return na("No headings");
      for (let i = 1; i < page.headings.length; i++) {
        const prev = page.headings[i - 1]!;
        const cur = page.headings[i]!;
        if (cur.level > prev.level + 1) return fail(`Jumps from H${prev.level} to H${cur.level} at ${quote(cur.text, 50)}`);
      }
      return pass("Headings in order");
    },
  }),
  pageCheck({
    id: "seo.lang", family: "seo", tier: "established", weight: 3, severity: "notice",
    title: "Page language not declared",
    why: "The lang attribute helps engines serve the page to the right audience and screen readers pronounce it.",
    fix: "Set <html lang=\"…\"> (WordPress: Settings → General → Site Language).",
    evaluate: ({ page }) => (page.lang ? pass(`lang="${page.lang}"`) : fail("No lang attribute on <html>")),
  }),
  pageCheck({
    id: "seo.viewport", family: "seo", tier: "established", weight: 5, severity: "warning",
    title: "Not set up for mobile",
    why: "Google indexes the mobile version of pages; without a viewport tag, phones show a shrunken desktop page.",
    fix: "Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"> (most themes do).",
    evaluate: ({ page }) => (page.viewport ? pass("Mobile viewport set") : fail("No mobile viewport meta tag")),
  }),
  pageCheck({
    id: "seo.internal_links_ok", family: "seo", tier: "established", weight: 5, severity: "warning",
    title: "Broken internal links",
    why: "Broken links waste crawl time, lose ranking signals, and frustrate visitors.",
    fix: "Update or remove links that return errors, or redirect the old addresses.",
    evaluate: ({ page }) => {
      const checked = page.internalLinks.filter((l) => l.status !== null);
      if (checked.length === 0) return na("No internal links checked");
      const broken = checked.filter((l) => l.status === 0 || (l.status ?? 0) >= 400);
      if (broken.length === 0) return pass(`${plural(checked.length, "internal link")} checked, none broken`);
      return partial(1 - broken.length / checked.length, `${broken.length} of ${checked.length} internal links broken, e.g. ${broken[0]!.url}`);
    },
  }),
  pageCheck({
    id: "seo.image_alt", family: "seo", tier: "established", weight: 4, severity: "warning",
    title: "Images without alt text",
    why: "Alt text is how engines and screen readers understand images; it also helps image search.",
    fix: "Describe each meaningful image in its alt text; use alt=\"\" for decorative ones.",
    evaluate: ({ page }) => {
      const { total, withAlt } = page.images;
      if (total === 0) return na("No images");
      return withAlt === total ? pass(`All ${plural(total, "image")} have alt text`) : partial(withAlt / total, `${total - withAlt} of ${total} images have no alt text`);
    },
  }),
];
