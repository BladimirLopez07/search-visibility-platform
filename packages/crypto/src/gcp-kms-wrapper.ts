import { KeyManagementServiceClient } from "@google-cloud/kms";
import type { KeyWrapper } from "./envelope";

const toBuffer = (v: Uint8Array | string | null | undefined, field: string): Buffer => {
  if (v == null) throw new Error(`KMS response missing ${field}`);
  return typeof v === "string" ? Buffer.from(v, "base64") : Buffer.from(v);
};

/** Wraps data keys with a Cloud KMS symmetric key (ADR-0007). */
export class GcpKmsKeyWrapper implements KeyWrapper {
  constructor(
    private readonly keyName: string,
    private readonly client: KeyManagementServiceClient = new KeyManagementServiceClient(),
  ) {}
  async wrap(dek: Buffer): Promise<Buffer> {
    const [res] = await this.client.encrypt({ name: this.keyName, plaintext: dek });
    return toBuffer(res.ciphertext, "ciphertext");
  }
  async unwrap(wrapped: Buffer): Promise<Buffer> {
    const [res] = await this.client.decrypt({ name: this.keyName, ciphertext: wrapped });
    return toBuffer(res.plaintext, "plaintext");
  }
}
