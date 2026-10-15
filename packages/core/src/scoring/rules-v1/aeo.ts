import type { Check } from "../types";
import { fail, isListing, isMeaningfulType, LISTING, LONG_FORM_WORDS, na, pageCheck, partial, pass, plural, quote } from "./helpers";

const MIN_WORDS = 150;
const ANSWER_MAX_WORDS = 60;

export const AEO_CHECKS: readonly Check[] = [
  pageCheck({
    id: "aeo.content_in_html", family: "aeo", tier: "established", weight: 10, severity: "critical",
    title: "Little text for answer engines to use",
    why: "Answer engines quote the text in the HTML as delivered. A page with little text gives them nothing to use, and text that only appears after JavaScript runs may never be seen.",
    fix: "Add useful text that answers what visitors come for. If the page shows much more text in a browser, render it on the server (WordPress does by default; check page builders and JavaScript widgets).",
    evaluate: ({ page }) =>
      page.wordCount >= MIN_WORDS
        ? pass(`${page.wordCount} words of text in the HTML`)
        : partial(page.wordCount / MIN_WORDS, `Only ${plural(page.wordCount, "word")} of text in the HTML`),
  }),
  pageCheck({
    id: "aeo.question_headings", family: "aeo", tier: "likely", weight: 4, severity: "notice",
    title: "No question-style headings",
    why: "Headings phrased as the questions people ask make it easy for answer engines to match and quote a section.",
    fix: "Turn key section headings into questions your customers ask (\"How much does X cost?\").",
    evaluate: ({ page }) => {
      if (isListing(page)) return na(LISTING);
      if (page.wordCount < LONG_FORM_WORDS) return na("Short page");
      return page.questionHeadings.length > 0
        ? pass(`${plural(page.questionHeadings.length, "question heading")}, e.g. ${quote(page.questionHeadings[0]!, 60)}`)
        : fail("No question-style headings");
    },
  }),
  pageCheck({
    id: "aeo.answer_first", family: "aeo", tier: "likely", weight: 5, severity: "warning",
    title: "Answers aren't up front",
    why: "Answer engines favor a short, direct answer right after the heading; most AI citations come from the top of a page.",
    fix: "Open the page and each question section with a 1–2 sentence answer (under 60 words), then the detail.",
    evaluate: ({ page }) => {
      if (isListing(page)) return na(LISTING);
      const hasH1 = page.headings.some((h) => h.level === 1);
      if (!hasH1 && page.questionHeadings.length === 0) return na("No H1 or question headings");
      if (page.answerParagraphWords.length === 0) return fail("No paragraph follows the H1 or question headings");
      if (page.answerParagraphWords.some((w) => w > 0 && w <= ANSWER_MAX_WORDS)) return pass("A short answer follows a heading");
      return fail(`The text after the headings runs ${Math.min(...page.answerParagraphWords)}+ words; open with a short answer`);
    },
  }),
  pageCheck({
    id: "aeo.structured_lists", family: "aeo", tier: "likely", weight: 2, severity: "notice",
    title: "No lists or tables",
    why: "Steps, options, and comparisons in lists or tables are easy for engines to lift into answers.",
    fix: "Present steps, features, or comparisons as a list or table.",
    evaluate: ({ page }) => {
      if (isListing(page)) return na(LISTING);
      if (page.wordCount < LONG_FORM_WORDS) return na("Short page");
      return page.listsAndTables > 0 ? pass(`${plural(page.listsAndTables, "list or table", "lists or tables")}`) : fail("No lists or tables");
    },
  }),
  pageCheck({
    id: "aeo.schema_page_type", family: "aeo", tier: "likely", weight: 4, severity: "warning",
    title: "No usable structured data",
    why: "Structured data (JSON-LD) states what a page is (article, product, business) in a form machines read reliably.",
    fix: "Add JSON-LD for the page type (SEO plugins add Article, Organization, and Breadcrumb data) and fix any that won't parse.",
    evaluate: ({ page }) => {
      if (page.jsonLd.parseErrors > 0) return fail(`${plural(page.jsonLd.parseErrors, "JSON-LD block")} can't be parsed`);
      const found = page.jsonLd.types.filter(isMeaningfulType);
      return found.length > 0 ? pass(`Structured data: ${found.slice(0, 4).join(", ")}`) : fail("No structured data (JSON-LD)");
    },
  }),
  pageCheck({
    id: "aeo.faq_markup", family: "aeo", tier: "emerging", weight: 1, severity: "notice",
    title: "Questions without FAQ markup",
    why: "Emerging: FAQPage markup may help engines pair questions with answers. Google no longer shows FAQ rich results, so this is weighted lightly.",
    fix: "If the page is a real FAQ, add FAQPage JSON-LD that matches the visible questions and answers.",
    evaluate: ({ page }) => {
      if (isListing(page)) return na(LISTING);
      if (page.questionHeadings.length === 0) return na("No question headings");
      return page.jsonLd.types.includes("FAQPage") ? pass("FAQPage markup present") : fail("Question headings without FAQPage markup");
    },
  }),
];
