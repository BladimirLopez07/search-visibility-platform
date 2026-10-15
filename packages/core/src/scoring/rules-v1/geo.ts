import { AI_SEARCH_BOTS, AI_TRAINING_BOTS } from "../facts";
import type { Check } from "../types";
import { fail, isArticle, isListing, LISTING, LONG_FORM_WORDS, na, pageCheck, partial, pass, plural, siteCheck } from "./helpers";

const MIN_WORDS = 150;

export const GEO_CHECKS: readonly Check[] = [
  siteCheck({
    id: "geo.ai_search_bots", family: "geo", tier: "established", weight: 10, severity: "critical",
    title: "AI search crawlers are blocked",
    why: "ChatGPT search, Claude, and Perplexity can only cite sites their search crawlers may read. Blocking them removes you from their answers.",
    fix: "In robots.txt, allow OAI-SearchBot, Claude-SearchBot, and PerplexityBot. (You can still block training bots like GPTBot.)",
    evaluate: ({ site }) => {
      const blocked = AI_SEARCH_BOTS.filter((b) => !site.aiSearchBots[b]);
      if (blocked.length === 0) return pass("OAI-SearchBot, Claude-SearchBot, and PerplexityBot are allowed");
      return partial((AI_SEARCH_BOTS.length - blocked.length) / AI_SEARCH_BOTS.length, `robots.txt blocks ${blocked.join(", ")}`);
    },
  }),
  siteCheck({
    id: "geo.organization_schema", family: "geo", tier: "likely", weight: 5, severity: "warning",
    title: "Business identity isn't spelled out",
    why: "Organization data with links to your official profiles helps AI systems recognize who you are and connect mentions of you across the web.",
    fix: "Add Organization or LocalBusiness JSON-LD to the homepage with name, url, and sameAs links to your official profiles.",
    evaluate: ({ homepage }) => {
      if (!homepage) return na("Homepage not scanned");
      const org = homepage.jsonLd.organization;
      if (!org) return fail("No Organization or LocalBusiness structured data on the homepage");
      if (!org.name || !org.url) return partial(0.5, "Organization data is missing its name or url");
      if (org.sameAs === 0) return partial(0.5, "Organization data has no sameAs links to official profiles");
      return pass(`Organization data with ${plural(org.sameAs, "sameAs link")}`);
    },
  }),
  siteCheck({
    id: "geo.llms_txt", family: "geo", tier: "info", weight: 0, severity: null,
    title: "llms.txt",
    why: "A proposed file that summarizes a site for AI tools. Google Search ignores it and AI crawlers rarely request it, so it isn't scored.",
    fix: "Optional. Useful mainly for documentation sites used by developer tools.",
    evaluate: ({ site }) => na(site.llmsTxt ? "/llms.txt found" : "No /llms.txt (no major search engine uses it yet)"),
  }),
  siteCheck({
    id: "geo.training_bots", family: "geo", tier: "info", weight: 0, severity: null,
    title: "AI training crawlers",
    why: "Training crawlers collect content to train AI models. Allowing or blocking them is your choice and doesn't change AI search answers.",
    fix: "No action needed unless you want to change your training-data policy in robots.txt.",
    evaluate: ({ site }) => {
      const blocked = AI_TRAINING_BOTS.filter((b) => !site.aiTrainingBots[b]);
      return na(blocked.length ? `robots.txt blocks AI training bots: ${blocked.join(", ")}. This doesn't affect AI search answers.` : "AI training bots are allowed.");
    },
  }),
  pageCheck({
    id: "geo.text_in_html", family: "geo", tier: "established", weight: 8, severity: "critical",
    title: "Little text AI crawlers can read",
    why: "The crawlers behind ChatGPT, Claude, and Perplexity read only the HTML and don't run JavaScript. With little text there, they have nothing to cite.",
    fix: "Add substantive text to the page. If it shows much more text in a browser, make sure that content is in the HTML the server sends (check page builders and JavaScript widgets).",
    evaluate: ({ page }) =>
      page.wordCount >= MIN_WORDS
        ? pass(`${page.wordCount} words visible without JavaScript`)
        : partial(page.wordCount / MIN_WORDS, `Only ${plural(page.wordCount, "word")} visible without JavaScript`),
  }),
  pageCheck({
    id: "geo.citable_facts", family: "geo", tier: "likely", weight: 5, severity: "warning",
    title: "No concrete facts to cite",
    why: "Research on generative engines found that statistics and quotations make content noticeably more likely to be cited.",
    fix: "Add specific figures, results, or short quotations from named sources where they're true and relevant.",
    evaluate: ({ page }) => {
      if (isListing(page)) return na(LISTING);
      if (page.wordCount < LONG_FORM_WORDS) return na("Short page");
      const n = page.statistics + page.quotations;
      const found = `${plural(page.statistics, "statistic")} and ${plural(page.quotations, "quotation")}`;
      if (n >= 2) return pass(found);
      return n === 1 ? partial(0.5, found) : fail("No statistics, figures, or quotations");
    },
  }),
  pageCheck({
    id: "geo.outbound_citations", family: "geo", tier: "likely", weight: 4, severity: "notice",
    title: "No sources cited",
    why: "Linking to the sources behind your claims makes content more trustworthy to readers and AI systems alike.",
    fix: "Link to the studies, standards, or official pages your content relies on.",
    evaluate: ({ page }) => {
      if (isListing(page)) return na(LISTING);
      if (page.wordCount < LONG_FORM_WORDS) return na("Short page");
      return page.outboundLinks > 0 ? pass(`${plural(page.outboundLinks, "link")} to outside sources`) : fail("No links to outside sources");
    },
  }),
  pageCheck({
    id: "geo.freshness", family: "geo", tier: "likely", weight: 3, severity: "notice",
    title: "No visible date",
    why: "AI systems favor current information; a published or updated date shows the content is fresh.",
    fix: "Show the published and last-updated dates, and include datePublished/dateModified in the page's structured data.",
    evaluate: ({ page }) => {
      if (page.isHomepage) return na("Homepage");
      if (isListing(page)) return na(LISTING);
      const date = page.modified ?? page.published;
      return date ? pass(`Dated ${date}`) : fail("No visible or structured date");
    },
  }),
  pageCheck({
    id: "geo.author", family: "geo", tier: "likely", weight: 3, severity: "notice",
    title: "Article without an author",
    why: "A named author with real expertise is a trust signal for search engines and AI answers.",
    fix: "Show the author's name on articles and include it in the Article structured data.",
    evaluate: ({ page }) => {
      if (page.isHomepage || !isArticle(page)) return na("Not an article");
      return page.author ? pass(`Author: ${page.author}`) : fail("No author shown");
    },
  }),
];
