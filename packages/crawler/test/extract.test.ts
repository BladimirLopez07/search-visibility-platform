import { describe, expect, it } from "vitest";
import { emptyPage, extractPage } from "../src/extract";

const URL_ = "https://northwind.test/guides/leaking-tap";
const input = { url: URL_, finalUrl: URL_, status: 200, isHomepage: false, xRobotsTag: null };

const ARTICLE = `<!doctype html><html lang="en-GB"><head>
<title> Fix a leaking tap | Northwind </title>
<meta name="Description" content="How to fix a leaking tap in five steps.">
<meta name="viewport" content="width=device-width">
<meta property="og:type" content="article">
<meta name="author" content="Meta Author">
<link rel="canonical" href="/guides/leaking-tap">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":["BlogPosting"],"datePublished":"2026-03-01","dateModified":"2026-04-02","author":{"@type":"Person","name":"Jordan Lee"}},{"@type":"Organization","name":"Northwind","url":"https://northwind.test/","sameAs":["https://x.com/nw","https://facebook.com/nw"]}]}</script>
<script type="application/ld+json">{ not json</script>
</head><body>
<header><nav><a href="/">Home</a><a href="/guides">Guides</a></nav></header>
<main>
<h1>Fix a leaking tap</h1>
<p>Turn off the water, swap the washer, and turn it back on.</p>
<h2>Why does a tap drip?</h2>
<p>A worn washer lets water past the valve seat.</p>
<h4>Tools</h4>
<ul><li>Spanner</li><li>Washer</li></ul>
<p>About 12% of household water is lost to leaks, costing $90 a year. <q>Small drips add up</q>, says <a href="https://www.epa.gov/watersense">the EPA</a>.</p>
<img src="a.jpg" alt="A tap"><img src="b.jpg" alt=""><img src="c.jpg">
<a href="/guides/next">Next guide</a>
</main>
<footer>Footer words should not count</footer>
</body></html>`;

describe("extractPage()", () => {
  const { facts, links } = extractPage(ARTICLE, input);

  it("reads the head", () => {
    expect(facts).toMatchObject({
      title: "Fix a leaking tap | Northwind",
      metaDescription: "How to fix a leaking tap in five steps.",
      canonical: URL_,
      lang: "en-GB",
      viewport: true,
      noindex: false,
      ogType: "article",
    });
  });

  it("reads headings, questions, and the answer paragraphs that follow them", () => {
    expect(facts.headings).toEqual([
      { level: 1, text: "Fix a leaking tap" },
      { level: 2, text: "Why does a tap drip?" },
      { level: 4, text: "Tools" },
    ]);
    expect(facts.questionHeadings).toEqual(["Why does a tap drip?"]);
    expect(facts.answerParagraphWords).toEqual([12, 9]);
    expect(facts.listsAndTables).toBe(1);
  });

  // Calibration 2026-10-14: our first users are in Guatemala, so Spanish question headings count too.
  it("recognizes Spanish question headings", () => {
    const es = extractPage(
      "<main><h2>¿Cuánto cuesta una página web?</h2><h2>Cómo elegir un hosting</h2><h2>Por qué elegirnos</h2><h2>Comodidad garantizada</h2><h2>Nuestros servicios</h2></main>",
      input,
    ).facts;
    expect(es.questionHeadings).toEqual(["¿Cuánto cuesta una página web?", "Cómo elegir un hosting", "Por qué elegirnos"]);
  });

  // Calibration 2026-10-14: MDN, page builders, and many themes wrap the text after a heading in its own section.
  it("finds the answer paragraph when the heading and text sit in different wrappers", () => {
    const wrapped = extractPage(
      `<main><div class="header"><h1>HTML basics</h1></div><section><p></p><p>HTML is the markup language that structures every web page.</p></section>
       <h2>What is a tag?</h2><div class="wp-block-group"><p>A tag marks where an element starts or ends.</p></div>
       <h2>Is CSS required?</h2><h3>Short answer</h3><p>No.</p></main>`,
      input,
    ).facts;
    // The H1 and the first question get their paragraphs; the second question is followed by another heading.
    expect(wrapped.answerParagraphWords).toEqual([10, 9]);
  });

  it("reads JSON-LD, including @graph, and counts blocks that don't parse", () => {
    expect(facts.jsonLd.types).toEqual(expect.arrayContaining(["BlogPosting", "Organization"]));
    expect(facts.jsonLd.parseErrors).toBe(1);
    expect(facts.jsonLd.organization).toEqual({ name: true, url: true, sameAs: 2 });
    expect(facts).toMatchObject({ published: "2026-03-01", modified: "2026-04-02", author: "Jordan Lee" });
  });

  it("counts images, facts, quotations, and links", () => {
    expect(facts.images).toEqual({ total: 3, withAlt: 2 });
    expect(facts.statistics).toBe(2);
    expect(facts.quotations).toBe(1);
    expect(facts.outboundLinks).toBe(1);
    expect(links).toEqual([
      { url: "https://northwind.test/", inNav: true },
      { url: "https://northwind.test/guides", inNav: true },
      { url: "https://northwind.test/guides/next", inNav: false },
    ]);
    expect(facts.internalLinks.every((l) => l.status === null)).toBe(true);
  });

  it("counts only main text: not navigation, header, footer, or scripts", () => {
    const html = "<html><body><nav>one two</nav><p>three four five</p><footer>six</footer><script>seven eight</script></body></html>";
    expect(extractPage(html, input).facts.wordCount).toBe(3);
    expect(extractPage("<ul><li>alpha</li><li>beta</li></ul>", input).facts.wordCount).toBe(2);
  });

  it("detects noindex from meta tags and the X-Robots-Tag header", () => {
    expect(extractPage('<meta name="robots" content="noindex, follow">', input).facts.noindex).toBe(true);
    expect(extractPage('<meta name="googlebot" content="none">', input).facts.noindex).toBe(true);
    expect(extractPage("<p>hi</p>", { ...input, xRobotsTag: "noindex" }).facts.noindex).toBe(true);
  });

  it("emptyPage() gives neutral facts for pages that didn't load", () => {
    expect(emptyPage({ ...input, status: 404 })).toMatchObject({ status: 404, title: null, wordCount: 0, internalLinks: [] });
  });
});
