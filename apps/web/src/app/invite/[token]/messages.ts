const MESSAGES: Record<string, string> = {
  invalid_invite: "This invite link isn't valid. It may have been revoked.",
  invite_used: "This invite has already been used.",
  invite_expired: "This invite has expired. Ask for a new one.",
  wrong_email: "This invite is for a different email address.",
};

export const inviteErrorMessage = (code: string) => MESSAGES[code] ?? "Something went wrong. Try again.";
