import { describe, expect, it } from "vitest";
import { sameSite, urlKey } from "./urls";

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
