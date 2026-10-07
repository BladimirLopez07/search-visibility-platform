import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { open, seal } from "../src/envelope";
import { createKeyWrapperFromEnv } from "../src/from-env";
import { GcpKmsKeyWrapper } from "../src/gcp-kms-wrapper";

const localKey = randomBytes(32).toString("base64");

describe("createKeyWrapperFromEnv()", () => {
  it("uses the local master key on the local stage", async () => {
    const w = createKeyWrapperFromEnv({ APP_STAGE: "local", LOCAL_MASTER_KEY: localKey });
    const sealed = await seal(w, "secret", "aad");
    expect(await open(w, sealed, "aad")).toBe("secret");
  });

  it("prefers Cloud KMS whenever KMS_KEY_NAME is set", () => {
    const w = createKeyWrapperFromEnv({ APP_STAGE: "local", LOCAL_MASTER_KEY: localKey, KMS_KEY_NAME: "projects/p/locations/l/keyRings/r/cryptoKeys/k" });
    expect(w).toBeInstanceOf(GcpKmsKeyWrapper);
  });

  it("refuses the local key outside the local stage", () => {
    expect(() => createKeyWrapperFromEnv({ APP_STAGE: "staging", LOCAL_MASTER_KEY: localKey })).toThrow(/KMS_KEY_NAME/);
    expect(() => createKeyWrapperFromEnv({ APP_STAGE: "production", LOCAL_MASTER_KEY: localKey })).toThrow(/KMS_KEY_NAME/);
    expect(() => createKeyWrapperFromEnv({ LOCAL_MASTER_KEY: localKey })).toThrow(/KMS_KEY_NAME/);
  });

  it("rejects a missing or wrong-size local key", () => {
    expect(() => createKeyWrapperFromEnv({ APP_STAGE: "local" })).toThrow(/LOCAL_MASTER_KEY/);
    expect(() => createKeyWrapperFromEnv({ APP_STAGE: "local", LOCAL_MASTER_KEY: randomBytes(16).toString("base64") })).toThrow(/32 bytes/);
  });
});
