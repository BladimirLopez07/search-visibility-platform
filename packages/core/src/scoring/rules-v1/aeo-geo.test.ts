import { describe, expect, it } from "vitest";
import { makePage, makeSite } from "../fixtures";
import type { PageFacts, SiteFacts } from "../facts";
import { AEO_CHECKS } from "./aeo";
import { GEO_CHECKS } from "./geo";

const ALL = [...AEO_CHECKS, ...GEO_CHECKS];
function evalPage(id: string, over: Partial<PageFacts> = {}) {
  const check = ALL.find((c) => c.id === id);
  if (!check || check.scope !== "page") throw new Error(`no page check ${id}`);
  const page = makePage(over);
  return check.evaluate({ page, site: makeSite(), pages: [page] });
}
/** Pass `null` for "homepage not scanned". */
function evalSite(id: string, over: Partial<SiteFacts> = {}, homepage: PageFacts | null = makePage()) {
  const check = ALL.find((c) => c.id === id);
  if (!check || check.scope !== "site") throw new Error(`no site check ${id}`);
  return check.evaluate({ site: makeSite(over), pages: homepage ? [homepage] : [], homepage: homepage ?? undefined });
}
const article = { isHomepage: false, url: "https://example.com/blog/post", ogType: "article", published: "2026-01-02" } as const;

describe("AEO checks", () => {
  it.each([
    ["aeo.content_in_html", {}, 1],
    ["aeo.content_in_html", { wordCount: 75 }, 0.5],
    ["aeo.content_in_html", { wordCount: 0 }, 0],
    ["aeo.question_headings", { questionHeadings: [] }, 0],
    ["aeo.question_headings", { wordCount: 120, questionHeadings: [] }, null],
    ["aeo.answer_first", {}, 1],
    ["aeo.answer_first", { answerParagraphWords: [140] }, 0],
    ["aeo.answer_first", { answerParagraphWords: [] }, 0],
    ["aeo.answer_first", { headings: [], questionHeadings: [], answerParagraphWords: [] }, null],
    ["aeo.structured_lists", { listsAndTables: 0 }, 0],
    ["aeo.structured_lists", { wordCount: 120, listsAndTables: 0 }, null],
    ["aeo.schema_page_type", {}, 1],
    ["aeo.schema_page_type", { jsonLd: { types: [], parseErrors: 0, organization: null } }, 0],
    ["aeo.schema_page_type", { jsonLd: { types: ["Organization"], parseErrors: 1, organization: null } }, 0],
    ["aeo.schema_page_type", { jsonLd: { types: ["Dentist"], parseErrors: 0, organization: null } }, 1],
    ["aeo.faq_markup", {}, 0],
    ["aeo.faq_markup", { jsonLd: { types: ["FAQPage"], parseErrors: 0, organization: null } }, 1],
    ["aeo.faq_markup", { questionHeadings: [] }, null],
  ] as const)("%s %j → %s", (id, over, expected) => {
    expect(evalPage(id, over as Partial<PageFacts>).value).toBe(expected);
  });
});

describe("GEO checks", () => {
  it.each([
    ["geo.text_in_html", { wordCount: 30 }, 0.2],
    ["geo.citable_facts", {}, 1],
    ["geo.citable_facts", { statistics: 0, quotations: 1 }, 0.5],
    ["geo.citable_facts", { statistics: 0, quotations: 0 }, 0],
    ["geo.citable_facts", { wordCount: 200, statistics: 0 }, null],
    ["geo.outbound_citations", { outboundLinks: 0 }, 0],
    ["geo.freshness", {}, null],
    ["geo.freshness", { ...article, modified: null, published: null, jsonLd: { types: ["Article"], parseErrors: 0, organization: null } }, 0],
    // Service, contact, and product pages aren't expected to carry a date (calibration 2026-10-14).
    ["geo.freshness", { isHomepage: false, url: "https://example.com/services", modified: null, published: null }, null],
    ["geo.freshness", { ...article, published: "2026-01-02" }, 1],
    ["geo.author", { ...article, author: null }, 0],
    ["geo.author", { ...article, author: "Jordan Lee" }, 1],
    ["geo.author", { isHomepage: false, url: "https://example.com/services" }, null],
    // Without structured data, og:type "article" counts only with a publish date: some themes tag every page "article".
    ["geo.author", { ...article, author: null, published: null, jsonLd: { types: [], parseErrors: 0, organization: null } }, null],
    ["geo.author", { ...article, author: null, jsonLd: { types: [], parseErrors: 0, organization: null } }, 0],
    // Yoast marks every WordPress page og:type "article"; its structured data says WebPage, and that wins.
    ["geo.author", { ...article, author: null, jsonLd: { types: ["WebPage", "Organization"], parseErrors: 0, organization: null } }, null],
    ["geo.author", { ...article, author: null, jsonLd: { types: ["Article", "WebPage"], parseErrors: 0, organization: null } }, 0],
  ] as const)("%s %j → %s", (id, over, expected) => {
    expect(evalPage(id, over as Partial<PageFacts>).value).toBe(expected);
  });

  it("AI search bots: partial credit by share allowed", () => {
    expect(evalSite("geo.ai_search_bots").value).toBe(1);
    const r = evalSite("geo.ai_search_bots", { aiSearchBots: { "OAI-SearchBot": false, "Claude-SearchBot": true, PerplexityBot: true } });
    expect(r.value).toBeCloseTo(2 / 3);
    expect(r.finding).toBe("robots.txt blocks OAI-SearchBot");
  });

  it("organization data on the homepage", () => {
    expect(evalSite("geo.organization_schema").value).toBe(1);
    expect(evalSite("geo.organization_schema", {}, makePage({ jsonLd: { types: [], parseErrors: 0, organization: null } })).value).toBe(0);
    expect(evalSite("geo.organization_schema", {}, makePage({ jsonLd: { types: ["Organization"], parseErrors: 0, organization: { name: true, url: true, sameAs: 0 } } })).value).toBe(0.5);
    expect(evalSite("geo.organization_schema", {}, null).value).toBeNull();
  });

  it("training bots and llms.txt are information only", () => {
    const blocked = evalSite("geo.training_bots", { aiTrainingBots: { GPTBot: false, ClaudeBot: false, "Google-Extended": true, "Applebot-Extended": true, CCBot: true } });
    expect(blocked).toEqual({ value: null, finding: "robots.txt blocks AI training bots: GPTBot, ClaudeBot. This doesn't affect AI search answers." });
    expect(evalSite("geo.llms_txt").value).toBeNull();
  });
});

describe("short pages", () => {
  // A short page isn't evidence of JavaScript rendering (calibration 2026-10-14: video posts on streaming.gt).
  it("say the page has little text without blaming JavaScript", () => {
    for (const id of ["aeo.content_in_html", "geo.text_in_html"]) {
      const check = ALL.find((c) => c.id === id)!;
      const { finding } = evalPage(id, { wordCount: 60 });
      expect(finding).toMatch(/60 words/);
      expect(`${check.title} ${finding}`).not.toMatch(/can't see|may depend on JavaScript/);
      expect(check.why).toMatch(/JavaScript/);
    }
  });
});

describe("listing pages", () => {
  // Calibration 2026-10-14: category archives on wpbeginner.com were marked down for having no sources, facts, or dates.
  const listing = { isHomepage: false, url: "https://example.com/category/news/", finalUrl: "https://example.com/category/news/" } as const;
  const collection = { isHomepage: false, url: "https://example.com/resources", finalUrl: "https://example.com/resources", jsonLd: { types: ["CollectionPage"], parseErrors: 0, organization: null } };
  const depthChecks = ["aeo.question_headings", "aeo.answer_first", "aeo.structured_lists", "aeo.faq_markup", "geo.citable_facts", "geo.outbound_citations", "geo.freshness"];
  it("skip content-depth checks", () => {
    for (const id of depthChecks) {
      const bare = { questionHeadings: [], answerParagraphWords: [], listsAndTables: 0, statistics: 0, quotations: 0, outboundLinks: 0, modified: null, published: null };
      expect(evalPage(id, { ...bare, ...listing }).value, `${id} by URL`).toBeNull();
      expect(evalPage(id, { ...bare, ...collection }).value, `${id} by CollectionPage`).toBeNull();
    }
  });
  it("still check that the page has text", () => {
    expect(evalPage("aeo.content_in_html", { ...listing, wordCount: 40 }).value).toBeLessThan(1);
  });
});
