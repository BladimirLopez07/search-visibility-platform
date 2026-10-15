import type { Rules } from "../types";
import { AEO_CHECKS } from "./aeo";
import { GEO_CHECKS } from "./geo";
import { SEO_CHECKS } from "./seo";

/**
 * Grading rules v1 (spec 2A §5). The owner changes grading here, through a normal code change with tests.
 * Every scan stores this version. A new version (v2) is a new folder; v1 stays so old results stay explainable.
 */
export const RULES_V1: Rules = { version: "v1", checks: [...SEO_CHECKS, ...AEO_CHECKS, ...GEO_CHECKS] };
