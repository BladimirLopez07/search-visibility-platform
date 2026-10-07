import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** Wraps/unwraps data keys with a master key that never leaves the KMS. */
export interface KeyWrapper {
  wrap(dek: Buffer): Promise<Buffer>;
  unwrap(wrapped: Buffer): Promise<Buffer>;
}

/** Stored as JSON in the row. ciphertext = iv(12) | tag(16) | data. */
export type Sealed = { v: 1; ciphertext: string; wrappedDek: string };

const IV_BYTES = 12;
const TAG_BYTES = 16;

/**
 * Encrypts with a fresh AES-256-GCM data key wrapped by the KMS.
 * `aad` binds the ciphertext to its row (e.g. "ai_provider_keys:<workspaceId>:<provider>")
 * so it can't be copied to another row and still decrypt.
 */
export async function seal(wrapper: KeyWrapper, plaintext: string, aad: string): Promise<Sealed> {
  const dek = randomBytes(32);
  try {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv("aes-256-gcm", dek, iv);
    cipher.setAAD(Buffer.from(aad, "utf8"));
    const data = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const wrapped = await wrapper.wrap(dek);
    return {
      v: 1,
      ciphertext: Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64"),
      wrappedDek: wrapped.toString("base64"),
    };
  } finally {
    dek.fill(0);
  }
}

export async function open(wrapper: KeyWrapper, sealed: Sealed, aad: string): Promise<string> {
  if (sealed.v !== 1) throw new Error(`Unsupported envelope version ${String(sealed.v)}`);
  const dek = await wrapper.unwrap(Buffer.from(sealed.wrappedDek, "base64"));
  try {
    const bytes = Buffer.from(sealed.ciphertext, "base64");
    const iv = bytes.subarray(0, IV_BYTES);
    const tag = bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
    const data = bytes.subarray(IV_BYTES + TAG_BYTES);
    const decipher = createDecipheriv("aes-256-gcm", dek, iv);
    decipher.setAAD(Buffer.from(aad, "utf8"));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } finally {
    dek.fill(0);
  }
}
