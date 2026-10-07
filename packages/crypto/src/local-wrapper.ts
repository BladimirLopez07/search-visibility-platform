import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { KeyWrapper } from "./envelope";

/**
 * Wraps data keys with an in-process AES-256-GCM master key. Used by tests and by the
 * local stage only (createKeyWrapperFromEnv refuses it on staging/production, ADR-0013).
 */
export class LocalKeyWrapper implements KeyWrapper {
  constructor(private readonly masterKey: Buffer) {
    if (masterKey.length !== 32) throw new Error("master key must be 32 bytes");
  }
  async wrap(dek: Buffer): Promise<Buffer> {
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", this.masterKey, iv);
    const data = Buffer.concat([c.update(dek), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), data]);
  }
  async unwrap(wrapped: Buffer): Promise<Buffer> {
    const d = createDecipheriv("aes-256-gcm", this.masterKey, wrapped.subarray(0, 12));
    d.setAuthTag(wrapped.subarray(12, 28));
    return Buffer.concat([d.update(wrapped.subarray(28)), d.final()]);
  }
}
