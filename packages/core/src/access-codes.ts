import { createHash, randomInt } from "node:crypto";

/** Crockford base32: no I, L, O, U. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const BODY_LENGTH = 28; // 28 x 5 bits = 140 bits of entropy (SECURITY.md requires >= 128)
const PREFIX = "SVP";

export function generateAccessCode(): string {
  let body = "";
  for (let i = 0; i < BODY_LENGTH; i++) body += ALPHABET[randomInt(ALPHABET.length)];
  return [PREFIX, ...(body.match(/.{4}/g) ?? [])].join("-");
}

/** Returns the canonical 28-char body, or null if the input can't be a valid code. */
export function normalizeAccessCode(input: string): string | null {
  let s = input.toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (s.length === BODY_LENGTH + PREFIX.length && s.startsWith(PREFIX)) s = s.slice(PREFIX.length);
  s = s.replace(/[IL]/g, "1").replace(/O/g, "0");
  if (s.length !== BODY_LENGTH) return null;
  for (const ch of s) if (!ALPHABET.includes(ch)) return null;
  return s;
}

/** Codes are stored only as this hash. */
export function hashAccessCode(body: string): string {
  return createHash("sha256").update(body, "utf8").digest("hex");
}

/** Safe to display in admin lists after creation. */
export function accessCodeHint(body: string): string {
  return `${PREFIX}-${body.slice(0, 4)}…`;
}
