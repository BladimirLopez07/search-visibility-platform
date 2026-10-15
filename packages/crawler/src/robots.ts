import robotsParser from "robots-parser";

export type Robots = { found: "found" | "missing" | "error"; allows(url: string, agent: string): boolean; sitemaps: string[] };

/** No file (or an unreadable one) allows everything, as search engines treat it. */
export function parseRobots(robotsUrl: string, text: string | null, found: Robots["found"]): Robots {
  const parser = text ? robotsParser(robotsUrl, text) : null;
  return {
    found,
    allows: (url, agent) => parser?.isAllowed(url, agent) ?? true,
    sitemaps: parser?.getSitemaps() ?? [],
  };
}
