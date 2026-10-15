/** The contract between the crawler (which produces facts) and the scoring engine (which reads them). */
export type Family = "seo" | "aeo" | "geo";
export const FAMILIES: readonly Family[] = ["seo", "aeo", "geo"];

/** Crawlers behind AI search answers: blocking them removes a site from citations. */
export const AI_SEARCH_BOTS = ["OAI-SearchBot", "Claude-SearchBot", "PerplexityBot"] as const;
/** Crawlers that collect training data: blocking them is the owner's choice and costs no points (owner decision 2026-10-13). */
export const AI_TRAINING_BOTS = ["GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended", "CCBot"] as const;
export type AiSearchBot = (typeof AI_SEARCH_BOTS)[number];
export type AiTrainingBot = (typeof AI_TRAINING_BOTS)[number];

export type SiteFacts = {
  /** Origin after redirects, e.g. "https://www.example.com". */
  origin: string;
  https: boolean;
  robotsTxt: "found" | "missing" | "error";
  /** Whether robots.txt lets each bot fetch the homepage. */
  aiSearchBots: Record<AiSearchBot, boolean>;
  aiTrainingBots: Record<AiTrainingBot, boolean>;
  sitemap: { found: boolean; urlCount: number };
  llmsTxt: boolean;
  pagesFound: number;
  pagesFetched: number;
  /** Fewer pages fetched than intended (slow site or time budget). */
  partial: boolean;
};

export type OrganizationFacts = { name: boolean; url: boolean; sameAs: number };

/** schema.org LocalBusiness subtypes whose names don't end in "Business" (common ones). */
const LOCAL_BUSINESS_TYPES = [
  "LocalBusiness", "ProfessionalService", "LegalService", "Attorney", "Dentist", "Physician", "MedicalClinic", "RealEstateAgent",
  "Plumber", "Electrician", "RoofingContractor", "GeneralContractor", "Restaurant", "Hotel",
];
/** Organization, Corporation, or a LocalBusiness type: the "who is this" entity on a homepage. */
export const isOrganizationType = (t: string) =>
  t === "Organization" || t === "Corporation" || LOCAL_BUSINESS_TYPES.includes(t) || /(?:Business|Store|Organization)$/.test(t);

export type PageFacts = {
  url: string;
  finalUrl: string;
  /** 0 = no response. */
  status: number;
  isHomepage: boolean;
  noindex: boolean;
  googlebotAllowed: boolean;
  /** Absolute URL, or null when missing or invalid. */
  canonical: string | null;
  /** null when the site has no sitemap. */
  inSitemap: boolean | null;
  lang: string | null;
  viewport: boolean;
  title: string | null;
  metaDescription: string | null;
  headings: { level: number; text: string }[];
  /** Words of main text in the raw HTML (no navigation, header, footer, scripts). */
  wordCount: number;
  questionHeadings: string[];
  /** Word counts of the first paragraph after the H1 and after each question heading. */
  answerParagraphWords: number[];
  listsAndTables: number;
  images: { total: number; withAlt: number };
  /** status null = not checked. */
  internalLinks: { url: string; status: number | null }[];
  /** Links to other sites inside the main content. */
  outboundLinks: number;
  jsonLd: { types: string[]; parseErrors: number; organization: OrganizationFacts | null };
  ogType: string | null;
  published: string | null;
  modified: string | null;
  author: string | null;
  statistics: number;
  quotations: number;
};
