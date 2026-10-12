import { createHash, randomBytes } from "node:crypto";

export const ROLES = ["owner", "admin", "editor", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export const ACTIONS = [
  "workspace.delete",
  "billing.manage",
  "members.manage",
  "projects.manage",
  "connections.manage",
  "scan.run",
  "fixes.generate",
  "changes.apply.nonprod",
  "changes.apply.prod",
  "changes.approve",
  "rollback.nonprod",
  "rollback.prod",
  "view",
] as const;
export type Action = (typeof ACTIONS)[number];

const EDITOR: readonly Action[] = [
  "scan.run",
  "fixes.generate",
  "changes.apply.nonprod",
  "rollback.nonprod",
  "view",
];
const ADMIN: readonly Action[] = [
  ...EDITOR,
  "members.manage",
  "projects.manage",
  "connections.manage",
  "changes.apply.prod",
  "changes.approve",
  "rollback.prod",
];
const OWNER: readonly Action[] = [...ADMIN, "workspace.delete", "billing.manage"];

const MATRIX: Record<Role, ReadonlySet<Action>> = {
  owner: new Set(OWNER),
  admin: new Set(ADMIN),
  editor: new Set(EDITOR),
  viewer: new Set<Action>(["view"]),
};

export function can(role: Role, action: Action): boolean {
  return MATRIX[role].has(action);
}

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

/** Roles an invitation or role change can grant. Owner is never granted in v1 (no ownership transfer). */
export type InviteRole = Exclude<Role, "owner">;
export const INVITE_ROLES: readonly InviteRole[] = ["admin", "editor", "viewer"];
export const isInviteRole = (value: string): value is InviteRole => (INVITE_ROLES as readonly string[]).includes(value);

export const INVITE_TTL_DAYS = 7;

/** 256-bit random token for an invite link. Only its hash is stored. */
export function generateInviteToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** The parts of a plan that decide who can join (REQUIREMENTS task 13). */
export type SeatPlan = { seats: number; viewerSeats: boolean; rolesAndApprovals: boolean };

export const seatPlanOf = (plan: {
  limits: { seats: number };
  features: { viewerSeats: boolean; rolesAndApprovals: boolean };
}): SeatPlan => ({ seats: plan.limits.seats, viewerSeats: plan.features.viewerSeats, rolesAndApprovals: plan.features.rolesAndApprovals });

/** Whether a member or pending invite with this role takes a seat on this plan. */
export function usesSeat(role: Role, plan: SeatPlan): boolean {
  return !(role === "viewer" && plan.viewerSeats);
}

export type SeatDecision = "ok" | "role_not_in_plan" | "no_seats";

/** Can one more person hold `role`? `seatsUsed` counts members and pending invites that take a seat. */
export function checkSeat(role: InviteRole, plan: SeatPlan, seatsUsed: number): SeatDecision {
  if ((role === "admin" || role === "editor") && !plan.rolesAndApprovals) return "role_not_in_plan";
  if (usesSeat(role, plan) && seatsUsed >= plan.seats) return "no_seats";
  return "ok";
}

export type MemberChangeDecision = "ok" | "forbidden" | "owner_only";

/** Can `actor` change a member from `from` to `to` (null = remove)? Plan, seat, and last-owner checks are separate. */
export function checkMemberChange(actor: Role, from: Role, _to: InviteRole | null): MemberChangeDecision {
  if (!can(actor, "members.manage")) return "forbidden";
  if (from === "owner" && actor !== "owner") return "owner_only";
  return "ok";
}
