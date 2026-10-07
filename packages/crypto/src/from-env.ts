import type { KeyWrapper } from "./envelope";
import { GcpKmsKeyWrapper } from "./gcp-kms-wrapper";
import { LocalKeyWrapper } from "./local-wrapper";

/**
 * Cloud KMS whenever KMS_KEY_NAME is set. Otherwise, only on the local stage, a master key
 * from LOCAL_MASTER_KEY (base64, 32 bytes). Staging and production always need KMS (ADR-0013).
 */
export function createKeyWrapperFromEnv(env: Record<string, string | undefined> = process.env): KeyWrapper {
  if (env.KMS_KEY_NAME) return new GcpKmsKeyWrapper(env.KMS_KEY_NAME);
  if (env.APP_STAGE !== "local") {
    throw new Error("KMS_KEY_NAME is required outside the local stage (APP_STAGE=local allows LOCAL_MASTER_KEY)");
  }
  if (!env.LOCAL_MASTER_KEY) throw new Error("LOCAL_MASTER_KEY is required on the local stage when KMS_KEY_NAME is not set");
  return new LocalKeyWrapper(Buffer.from(env.LOCAL_MASTER_KEY, "base64"));
}
