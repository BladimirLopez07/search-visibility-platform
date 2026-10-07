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
