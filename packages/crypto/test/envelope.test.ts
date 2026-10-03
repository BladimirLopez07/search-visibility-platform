import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { open, seal } from "../src/envelope";
import { LocalKeyWrapper } from "../src/local-wrapper";

const wrapper = new LocalKeyWrapper(randomBytes(32));
const aad = "ai_provider_keys:ws-1:anthropic";

describe("envelope encryption", () => {
  it("round-trips plaintext", async () => {
    const sealed = await seal(wrapper, "sk-ant-secret", aad);
    expect(await open(wrapper, sealed, aad)).toBe("sk-ant-secret");
  });

  it("never contains the plaintext and differs every time", async () => {
    const a = await seal(wrapper, "sk-ant-secret", aad);
    const b = await seal(wrapper, "sk-ant-secret", aad);
    expect(a.ciphertext).not.toBe(b.ciphertext);
    expect(a.wrappedDek).not.toBe(b.wrappedDek);
    expect(Buffer.from(a.ciphertext, "base64").toString("utf8")).not.toContain("sk-ant-secret");
  });

  it("fails when the AAD (row binding) differs", async () => {
    const sealed = await seal(wrapper, "secret", aad);
    await expect(open(wrapper, sealed, "ai_provider_keys:ws-2:anthropic")).rejects.toThrow();
  });

  it("fails when the ciphertext is tampered with", async () => {
    const sealed = await seal(wrapper, "secret", aad);
    const bytes = Buffer.from(sealed.ciphertext, "base64");
    bytes[bytes.length - 1]! ^= 0xff;
    await expect(open(wrapper, { ...sealed, ciphertext: bytes.toString("base64") }, aad)).rejects.toThrow();
  });

  it("fails with a different master key", async () => {
    const sealed = await seal(wrapper, "secret", aad);
    await expect(open(new LocalKeyWrapper(randomBytes(32)), sealed, aad)).rejects.toThrow();
  });
});
