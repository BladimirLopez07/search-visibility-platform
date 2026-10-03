export type PlanId = "free" | "starter" | "pro" | "agency";
export const FREE_PLAN_ID: PlanId = "free";

export type PlanLimits = {
  projects: number;
  environmentsPerProject: number;
  seats: number;
  pagesPerScan: number;
  aiCreditsPerMonth: number;
};

export type PlanFeatures = {
  push: boolean;
  searchConsole: boolean;
  viewerSeats: boolean;
  rolesAndApprovals: boolean;
  byok: boolean;
  scheduledRescans: "none" | "weekly" | "daily";
};

export type PlanDefinition = {
  id: PlanId;
  name: string;
  rank: number;
  isPublic: boolean;
  limits: PlanLimits;
  features: PlanFeatures;
};

/** Seed data. The database copy is the source of truth at runtime and can be edited without a deploy. */
export const PLANS: readonly PlanDefinition[] = [
  {
    id: "free",
    name: "Free",
    rank: 0,
    isPublic: true,
    limits: { projects: 1, environmentsPerProject: 1, seats: 1, pagesPerScan: 50, aiCreditsPerMonth: 0 },
    features: { push: false, searchConsole: false, viewerSeats: false, rolesAndApprovals: false, byok: false, scheduledRescans: "none" },
  },
  {
    id: "starter",
    name: "Starter",
    rank: 1,
    isPublic: true,
    limits: { projects: 1, environmentsPerProject: 2, seats: 1, pagesPerScan: 500, aiCreditsPerMonth: 200 },
    features: { push: true, searchConsole: true, viewerSeats: true, rolesAndApprovals: false, byok: true, scheduledRescans: "weekly" },
  },
  {
    id: "pro",
    name: "Pro",
    rank: 2,
    isPublic: true,
    limits: { projects: 5, environmentsPerProject: 3, seats: 3, pagesPerScan: 2000, aiCreditsPerMonth: 1000 },
    features: { push: true, searchConsole: true, viewerSeats: true, rolesAndApprovals: true, byok: true, scheduledRescans: "weekly" },
  },
  {
    id: "agency",
    name: "Agency",
    rank: 3,
    isPublic: true,
    limits: { projects: 25, environmentsPerProject: 3, seats: 10, pagesPerScan: 10000, aiCreditsPerMonth: 5000 },
    features: { push: true, searchConsole: true, viewerSeats: true, rolesAndApprovals: true, byok: true, scheduledRescans: "daily" },
  },
];

export type EntitlementLike = { planId: string; startsAt: Date; endsAt: Date | null };

const RANK = new Map<string, number>(PLANS.map((p) => [p.id, p.rank]));

/** The plan a workspace is on right now: the highest-ranked active entitlement, or Free. */
export function resolveActivePlanId(entitlements: readonly EntitlementLike[], now: Date): string {
  let best: { id: string; rank: number } = { id: FREE_PLAN_ID, rank: -1 };
  for (const e of entitlements) {
    const rank = RANK.get(e.planId);
    if (rank === undefined) continue;
    const active = e.startsAt <= now && (e.endsAt === null || e.endsAt > now);
    if (active && rank > best.rank) best = { id: e.planId, rank };
  }
  return best.id;
}

/** True when one more item can be added without exceeding the limit. */
export function withinLimit(limit: number, current: number): boolean {
  return current < limit;
}
