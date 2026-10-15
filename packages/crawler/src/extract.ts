import { isOrganizationType, sameSite, type OrganizationFacts, type PageFacts } from "@svp/core";
import * as cheerio from "cheerio";
import { resolveUrl } from "./urls";

export type ExtractInput = { url: string; finalUrl: string; status: number; isHomepage: boolean; xRobotsTag: string | null };
export type ExtractedLink = { url: string; inNav: boolean };

// English and Spanish question openers. A lookahead, not \b: \b doesn't treat accented letters as part of a word.
const QUESTION =
  /\?\s*$|^¿|^(?:who|what|when|where|why|how|which|can|could|does|do|is|are|should|will|would|qu[ée]|c[óo]mo|cu[áa]ndo|d[óo]nde|por qu[ée]|cu[áa]l(?:es)?|cu[áa]nt[oa]s?|qui[ée]n(?:es)?|puedo|debo)(?=[\s,:]|$)/i;
/** Currency amounts, percentages, numbers with thousands separators, decimals. */
const STATISTIC = /[$€£]\s?\d+(?:[.,]\d+)*|\b\d+(?:[.,]\d+)?\s?%|\b\d{1,3}(?:,\d{3})+\b|\b\d+\.\d+\b/g;
const HEADINGS = "h1, h2, h3, h4, h5, h6";

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();
export const countWords = (s: string) => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export function emptyPage(input: ExtractInput): PageFacts {
  return {
    url: input.url, finalUrl: input.finalUrl, status: input.status, isHomepage: input.isHomepage,
    noindex: false, googlebotAllowed: true, canonical: null, inSitemap: null, lang: null, viewport: false,
    title: null, metaDescription: null, headings: [], wordCount: 0, questionHeadings: [], answerParagraphWords: [],
    listsAndTables: 0, images: { total: 0, withAlt: 0 }, internalLinks: [], outboundLinks: 0,
    jsonLd: { types: [], parseErrors: 0, organization: null }, ogType: null, published: null, modified: null,
    author: null, statistics: 0, quotations: 0,
  };
}

/** HTML → compact facts. Short strings only; the HTML itself is never kept. */
export function extractPage(html: string, input: ExtractInput): { facts: PageFacts; links: ExtractedLink[] } {
  const $ = cheerio.load(html);
  const meta = (selector: string) => collapse($(selector).first().attr("content") ?? "") || null;

  const robots = [meta('meta[name="robots" i]'), meta('meta[name="googlebot" i]'), input.xRobotsTag ?? ""].join(" ").toLowerCase();
  const canonicalHref = $('link[rel="canonical" i]').first().attr("href");
  const headingEls = $(HEADINGS).toArray();
  const headings = headingEls.map((el) => ({ level: Number(String($(el).prop("tagName")).slice(1)), text: collapse($(el).text()).slice(0, 200) }));
  const questionIdx = headings.flatMap((h, i) => (QUESTION.test(h.text) ? [i] : []));

  // The first non-empty paragraph after a heading in reading order, before the next heading. Not just siblings:
  // themes and page builders often wrap the heading and the text in different elements.
  const flow = $(`${HEADINGS}, p`).toArray();
  const answerParagraphWords: number[] = [];
  for (const heading of [$("h1").first().get(0), ...questionIdx.map((i) => headingEls[i])]) {
    if (!heading) continue;
    for (const el of flow.slice(flow.indexOf(heading) + 1)) {
      if (el.tagName !== "p") break;
      const words = countWords($(el).text());
      if (words > 0) {
        answerParagraphWords.push(words);
        break;
      }
    }
  }

  // Main text: drop chrome and code, separate block text so words don't run together.
  const content = cheerio.load(html);
  content("script, style, noscript, template, svg, nav, header, footer, aside").remove();
  const root = content("main").first().length ? content("main").first() : content("body");
  root.find("*").append(" ");
  const text = collapse(root.text());

  const links: ExtractedLink[] = [];
  const seen = new Set<string>();
  $("a[href]").each((_, el) => {
    const url = resolveUrl($(el).attr("href") ?? "", input.finalUrl);
    if (!url || !sameSite(url, input.finalUrl) || seen.has(url)) return;
    seen.add(url);
    links.push({ url, inNav: $(el).closest("nav, header").length > 0 });
  });
  let outboundLinks = 0;
  root.find("a[href]").each((_, el) => {
    const url = resolveUrl(content(el).attr("href") ?? "", input.finalUrl);
    if (url && !sameSite(url, input.finalUrl)) outboundLinks++;
  });

  const ld = readJsonLd($);
  const images = $("img");
  const facts: PageFacts = {
    ...emptyPage(input),
    noindex: /\b(?:noindex|none)\b/.test(robots),
    canonical: canonicalHref ? resolveUrl(canonicalHref, input.finalUrl) : null,
    lang: str($("html").attr("lang")),
    viewport: $('meta[name="viewport" i]').length > 0,
    title: collapse($("title").first().text()) || null,
    metaDescription: meta('meta[name="description" i]'),
    headings,
    wordCount: countWords(text),
    questionHeadings: questionIdx.map((i) => headings[i]!.text),
    answerParagraphWords,
    listsAndTables: root.find("ul, ol, table").length,
    images: { total: images.length, withAlt: images.filter((_, el) => $(el).attr("alt") !== undefined).length },
    internalLinks: links.slice(0, 200).map((l) => ({ url: l.url, status: null })),
    outboundLinks,
    jsonLd: { types: ld.types, parseErrors: ld.parseErrors, organization: ld.organization },
    ogType: meta('meta[property="og:type" i]'),
    published: ld.published ?? meta('meta[property="article:published_time" i]') ?? str($("time[datetime]").first().attr("datetime")),
    modified: ld.modified ?? meta('meta[property="article:modified_time" i]'),
    author: ld.author ?? meta('meta[name="author" i]') ?? (collapse($('[rel="author"], [itemprop="author"]').first().text()) || null),
    statistics: Math.min(50, text.match(STATISTIC)?.length ?? 0),
    quotations: root.find("blockquote, q").length,
  };
  return { facts, links };
}

type JsonLdSummary = {
  types: string[];
  parseErrors: number;
  organization: OrganizationFacts | null;
  published: string | null;
  modified: string | null;
  author: string | null;
};

function readJsonLd($: cheerio.CheerioAPI): JsonLdSummary {
  const types = new Set<string>();
  const acc: JsonLdSummary = { types: [], parseErrors: 0, organization: null, published: null, modified: null, author: null };
  const authorName = (v: unknown): string | null => {
    if (Array.isArray(v)) return authorName(v[0]);
    if (v && typeof v === "object") return str((v as Record<string, unknown>).name);
    return str(v);
  };
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    const n = node as Record<string, unknown>;
    if (Array.isArray(n["@graph"])) (n["@graph"] as unknown[]).forEach(visit);
    const nodeTypes = ([] as unknown[]).concat(n["@type"] ?? []).filter((t): t is string => typeof t === "string");
    nodeTypes.forEach((t) => types.add(t));
    if (!acc.organization && nodeTypes.some(isOrganizationType)) {
      acc.organization = {
        name: Boolean(str(n.name)),
        url: Boolean(str(n.url)),
        sameAs: ([] as unknown[]).concat(n.sameAs ?? []).filter((s) => typeof s === "string").length,
      };
    }
    acc.published ??= str(n.datePublished);
    acc.modified ??= str(n.dateModified);
    acc.author ??= authorName(n.author);
  };
  $('script[type="application/ld+json" i]').each((_, el) => {
    try {
      visit(JSON.parse($(el).text()));
    } catch {
      acc.parseErrors++;
    }
  });
  return { ...acc, types: [...types] };
}
