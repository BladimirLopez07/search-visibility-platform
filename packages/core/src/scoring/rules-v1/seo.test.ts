import { describe, expect, it } from "vitest";
import { makePage, makeSite } from "../fixtures";
import type { PageFacts, SiteFacts } from "../facts";
import { SEO_CHECKS } from "./seo";

function evalPage(id: string, over: Partial<PageFacts> = {}, others: PageFacts[] = []) {
  const check = SEO_CHECKS.find((c) => c.id === id);
  if (!check || check.scope !== "page") throw new Error(`no page check ${id}`);
  const page = makePage(over);
  return check.evaluate({ page, site: makeSite(), pages: [page, ...others] });
}
function evalSite(id: string, over: Partial<SiteFacts> = {}) {
  const check = SEO_CHECKS.find((c) => c.id === id);
  if (!check || check.scope !== "site") throw new Error(`no site check ${id}`);
  const homepage = makePage();
  return check.evaluate({ site: makeSite(over), pages: [homepage], homepage });
}
const other = (over: Partial<PageFacts> = {}) => makePage({ url: "https://example.com/other", isHomepage: false, title: "Another page title here", ...over });

describe("SEO checks", () => {
  it.each([
    ["seo.status_ok", {}, 1],
    ["seo.status_ok", { status: 404 }, 0],
    ["seo.status_ok", { status: 0 }, 0],
    ["seo.indexable", { noindex: true }, 0],
    ["seo.googlebot_allowed", { googlebotAllowed: false }, 0],
    ["seo.canonical", {}, 1],
    ["seo.canonical", { canonical: null }, 0],
    ["seo.canonical", { canonical: "https://elsewhere.com/" }, 0.5],
    ["seo.in_sitemap", { inSitemap: false }, 0],
    ["seo.in_sitemap", { inSitemap: null }, null],
    ["seo.title_present", { title: null }, 0],
    ["seo.title_length", { title: "x".repeat(80) }, 0.5],
    ["seo.title_length", { title: null }, null],
    ["seo.meta_description", { metaDescription: null }, 0],
    ["seo.meta_description", { metaDescription: "Too short." }, 0.5],
    ["seo.h1_single", { headings: [] }, 0],
    ["seo.h1_single", { headings: [{ level: 1, text: "A" }, { level: 1, text: "B" }] }, 0.5],
    ["seo.heading_order", { headings: [{ level: 1, text: "A" }, { level: 3, text: "C" }] }, 0],
    ["seo.heading_order", { headings: [] }, null],
    ["seo.lang", { lang: null }, 0],
    ["seo.viewport", { viewport: false }, 0],
    ["seo.internal_links_ok", { internalLinks: [{ url: "https://example.com/a", status: 200 }, { url: "https://example.com/b", status: 404 }] }, 0.5],
    ["seo.internal_links_ok", { internalLinks: [{ url: "https://example.com/a", status: null }] }, null],
    ["seo.image_alt", { images: { total: 4, withAlt: 1 } }, 0.25],
    ["seo.image_alt", { images: { total: 0, withAlt: 0 } }, null],
  ] as const)("%s %j → %s", (id, over, expected) => {
    expect(evalPage(id, over as Partial<PageFacts>).value).toBe(expected);
  });

  it("canonical pointing at a page that can't be indexed fails", () => {
    const target = other({ url: "https://example.com/old", noindex: true });
    expect(evalPage("seo.canonical", { canonical: "https://example.com/old" }, [target]).value).toBe(0);
  });

  it("title uniqueness compares scanned pages, and needs at least two", () => {
    expect(evalPage("seo.title_unique").value).toBeNull();
    expect(evalPage("seo.title_unique", {}, [other()]).value).toBe(1);
    expect(evalPage("seo.title_unique", {}, [other({ title: "example agency: seo for small firms " })]).value).toBe(0);
  });

  it("site checks: HTTPS and sitemap", () => {
    expect(evalSite("seo.https").value).toBe(1);
    expect(evalSite("seo.https", { https: false }).value).toBe(0);
    expect(evalSite("seo.sitemap", { sitemap: { found: false, urlCount: 0 } }).value).toBe(0);
  });

  it("findings say what was found", () => {
    expect(evalPage("seo.title_length", { title: "x".repeat(80) }).finding).toBe("Title is 80 characters (aim for 15–65)");
    expect(evalPage("seo.image_alt", { images: { total: 4, withAlt: 1 } }).finding).toBe("3 of 4 images have no alt text");
  });
});
