// Safe fetching and HTML → facts (ADR-0010). Knows nothing about scores.
export { crawlSite, CrawlError, CRAWLER_BOT, userAgent, type CrawlOptions, type CrawlOutput, type CrawlProgress } from "./crawl";
export { BlockedAddressError, isAllowedAddress } from "./guard";
