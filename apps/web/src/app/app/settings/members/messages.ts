const MESSAGES: Record<string, string> = {
  forbidden: "You don't have permission to manage members.",
  owner_only: "Only an owner can change or remove an owner.",
  last_owner: "A workspace needs at least one owner.",
  no_seats: "No seats left on your plan. Upgrade on the Plans page for more seats.",
  role_not_in_plan: "Admin and Editor roles come with the Pro and Agency plans.",
  already_member: "That person is already a member of this workspace.",
  already_invited: "That email already has a pending invite. Revoke it to create a new one.",
  invalid_role: "Choose Admin, Editor, or Viewer.",
  not_found: "That member or invite no longer exists.",
};

export const memberErrorMessage = (code: string) => MESSAGES[code] ?? "Something went wrong. Try again.";
