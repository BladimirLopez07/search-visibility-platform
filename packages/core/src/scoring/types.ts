import type { Family, PageFacts, SiteFacts } from "./facts";

/** Evidence behind a check (spec 2A §4.2). "info" lines are shown but never scored. */
export type Tier = "established" | "likely" | "emerging" | "info";
export type Severity = "critical" | "warning" | "notice";

/** value: 1 pass, 0 fail, between = partial, null = not applicable. `finding` says what was found. */
export type Outcome = { value: number | null; finding: string };

export type PageContext = { page: PageFacts; site: SiteFacts; pages: readonly PageFacts[] };
export type SiteContext = { site: SiteFacts; pages: readonly PageFacts[]; homepage: PageFacts | undefined };

type CheckBase = {
  id: string;
  family: Family;
  tier: Tier;
  weight: number;
  severity: Severity | null;
  /** Issue headline. */
  title: string;
  why: string;
  fix: string;
};
export type PageCheck = CheckBase & { scope: "page"; blocker?: boolean; evaluate: (ctx: PageContext) => Outcome };
export type SiteCheck = CheckBase & { scope: "site"; evaluate: (ctx: SiteContext) => Outcome };
export type Check = PageCheck | SiteCheck;
export type Rules = { version: string; checks: readonly Check[] };

export type Scores = Record<Family, number>;
export type CheckResult = { id: string; value: number | null; finding: string };
export type PageResult = { url: string; scores: Scores; blockedBy: string | null; checks: CheckResult[] };
export type Issue = {
  checkId: string;
  family: Family;
  tier: Tier;
  severity: Severity;
  title: string;
  why: string;
  fix: string;
  /** Up to 20 affected page URLs (empty for site-level checks). */
  pages: string[];
  pageCount: number;
  /** How much the family's site score would rise if this were fixed everywhere. */
  pointsToGain: number;
  /** The page can't be indexed, so it scores 0 in all three areas; `pointsToGain` then adds up all three. */
  blocker: boolean;
  example: string;
};
export type InfoLine = { checkId: string; title: string; finding: string };
export type ScanResult = {
  scoringVersion: string;
  scores: Scores;
  siteChecks: CheckResult[];
  pages: PageResult[];
  issues: Issue[];
  info: InfoLine[];
  pagesFound: number;
  pagesScanned: number;
  partial: boolean;
};
