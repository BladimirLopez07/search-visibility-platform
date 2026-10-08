const MESSAGES: Record<string, string> = {
  invalid_code: "That code isn't valid. Check it and try again.",
  code_revoked: "This code has been revoked.",
  code_expired: "This code has expired.",
  code_used_up: "This code has reached its redemption limit.",
  already_redeemed: "This workspace has already used this code.",
  forbidden: "Only the workspace owner can redeem codes.",
};
export const redeemErrorMessage = (code: string) => MESSAGES[code] ?? "Something went wrong. Try again.";
