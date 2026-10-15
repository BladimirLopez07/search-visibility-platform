import type { PageFacts, SiteFacts } from "./facts";

/** A healthy site; tests override what they need. Exported as "@svp/core/testing" (tests only). */
export function makeSite(over: Partial<SiteFacts> = {}): SiteFacts {
  return {
    origin: "https://example.com",
    https: true,
    robotsTxt: "found",
    aiSearchBots: { "OAI-SearchBot": true, "Claude-SearchBot": true, PerplexityBot: true },
    aiTrainingBots: { GPTBot: true, ClaudeBot: true, "Google-Extended": true, "Applebot-Extended": true, CCBot: true },
    sitemap: { found: true, urlCount: 3 },
    llmsTxt: false,
    pagesFound: 1,
    pagesFetched: 1,
    partial: false,
    ...over,
  };
}

/** A healthy page; tests override what they need. */
export function makePage(over: Partial<PageFacts> = {}): PageFacts {
  const url = over.url ?? "https://example.com/";
  return {
    url,
    finalUrl: url,
    status: 200,
    isHomepage: url === "https://example.com/",
    noindex: false,
    googlebotAllowed: true,
    canonical: url,
    inSitemap: true,
    lang: "en",
    viewport: true,
    title: "Example Agency: SEO for small firms",
    metaDescription: "We help small firms get found on Google and in AI answers with plain, practical fixes.",
    headings: [
      { level: 1, text: "SEO for small firms" },
      { level: 2, text: "What do we do?" },
    ],
    wordCount: 400,
    questionHeadings: ["What do we do?"],
    answerParagraphWords: [32],
    listsAndTables: 1,
    images: { total: 2, withAlt: 2 },
    internalLinks: [{ url: "https://example.com/about", status: 200 }],
    outboundLinks: 1,
    jsonLd: { types: ["Organization"], parseErrors: 0, organization: { name: true, url: true, sameAs: 2 } },
    ogType: "website",
    published: null,
    modified: "2026-09-01",
    author: null,
    statistics: 2,
    quotations: 0,
    ...over,
  };
}
