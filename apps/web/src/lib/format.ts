export const formatDate = (d: Date) => d.toLocaleDateString("en-US", { dateStyle: "medium" });
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "jordan@agency.com" → "jo•••@agency.com": enough to recognize, not enough to harvest. */
export function maskEmail(email: string): string {
  const at = email.indexOf("@");
  if (at < 1) return "•••";
  return `${email.slice(0, Math.min(2, at))}•••${email.slice(at)}`;
}
