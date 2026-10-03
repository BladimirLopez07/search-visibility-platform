import type { KeyWrapper } from "./envelope";
import { GcpKmsKeyWrapper } from "./gcp-kms-wrapper";

/** Every deployment stage, including local, uses real KMS (ADR-0007). */
export function createKeyWrapperFromEnv(env: NodeJS.ProcessEnv = process.env): KeyWrapper {
  const keyName = env.KMS_KEY_NAME;
  if (!keyName) throw new Error("KMS_KEY_NAME is required");
  return new GcpKmsKeyWrapper(keyName);
}
