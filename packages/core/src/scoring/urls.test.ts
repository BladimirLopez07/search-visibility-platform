import { describe, expect, it } from "vitest";
import { isListingUrl, sameSite, urlKey } from "./urls";

describe("urlKey()", () => {
  it("ignores scheme, www, fragment, and a trailing slash, but keeps the query and port", () => {
    expect(urlKey("https://www.Example.com/about/#team")).toBe(urlKey("http://example.com/about"));
    expect(urlKey("https://example.com/")).toBe("example.com/");
    expect(urlKey("https://example.com/a?x=1")).toBe("example.com/a?x=1");
    expect(urlKey("http://localhost:4555/a/")).toBe("localhost:4555/a");
  });
});

describe("sameSite()", () => {
  it("treats www and the apex as one site", () => {
    expect(sameSite("https://www.example.com/a", "https://example.com/")).toBe(true);
    expect(sameSite("https://blog.example.com/", "https://example.com/")).toBe(false);
    expect(sameSite("not a url", "https://example.com/")).toBe(false);
  });
});

describe("isListingUrl()", () => {
  it("recognizes archive and index pages that list other pages", () => {
    for (const u of ["/category/news/", "/tag/seo", "/author/jo/", "/blog/", "/blog/page/2/", "/2024/05/", "/topics/wordpress/", "/es/category/noticias/", "/collections/vitrinas", "/collections/all/", "/product-category/shoes/", "/shop/"]) {
      expect(isListingUrl(`https://example.com${u}`), u).toBe(true);
    }
  });
  it("leaves content pages alone", () => {
    for (const u of ["/", "/about", "/blog/how-to-scan", "/services/categoryless", "/2024/05/my-post/", "/tags-and-labels-explained", "/collections/vitrinas/products/vitrina-2-puertas", "/shop/red-shoes"]) {
      expect(isListingUrl(`https://example.com${u}`), u).toBe(false);
    }
  });
});
