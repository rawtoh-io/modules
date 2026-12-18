// Shared by the modules' copies of the encryption at rest (identity-crypto.ts,
// secret-crypto.ts). They must all behave the same and read the same format.
import { describe, expect, test } from "bun:test";

interface Crypto {
  ready: () => Promise<void>;
  encrypt: (plaintext: string, orgId: string, id: string) => Promise<string>;
  decrypt: (stored: string, orgId: string, id: string) => Promise<string>;
}

const KEY = Buffer.alloc(32, 1).toString("base64");
const OTHER_KEY = Buffer.alloc(32, 2).toString("base64");

// Written once with KEY. If this stops decrypting, so does every row in production.
const STORED = "v1.PPdlDckF4CWon5ar._OaU7XGur2KH0z5FFoEH3hf8R-yAQQ";

/** `load` must return a fresh copy of the module each time: the key is cached on first use. */
export function testEncryption(load: () => Promise<Crypto>): void {
  const withKey = async (key: string | undefined) => {
    if (key === undefined) delete process.env.ENCRYPTION_KEY;
    else process.env.ENCRYPTION_KEY = key;
    return load();
  };

  describe("encryption at rest", () => {
    test("round trip, never in clear, never twice the same", async () => {
      const c = await withKey(KEY);
      const a = await c.encrypt("s3cret é", "org", "id");
      const b = await c.encrypt("s3cret é", "org", "id");
      expect(a).toStartWith("v1.");
      expect(a).not.toContain(Buffer.from("s3cret").toString("base64url"));
      expect(a).not.toBe(b);
      expect(await c.decrypt(a, "org", "id")).toBe("s3cret é");
    });

    test("still reads a value stored earlier", async () => {
      expect(await (await withKey(KEY)).decrypt(STORED, "org", "id")).toBe("s3cret");
    });

    test("a value copied to another org or row does not decrypt", async () => {
      const c = await withKey(KEY);
      await expect(c.decrypt(STORED, "org2", "id")).rejects.toThrow("Failed to decrypt");
      await expect(c.decrypt(STORED, "org", "id2")).rejects.toThrow("Failed to decrypt");
    });

    test("an altered value does not decrypt", async () => {
      const c = await withKey(KEY);
      const parts = STORED.split(".");
      for (const i of [1, 2]) {
        const bytes = Buffer.from(parts[i], "base64url");
        bytes[0] ^= 1;
        const altered = parts.with(i, bytes.toString("base64url")).join(".");
        await expect(c.decrypt(altered, "org", "id")).rejects.toThrow("Failed to decrypt");
      }
    });

    test("another key does not decrypt", async () => {
      const c = await withKey(OTHER_KEY);
      await expect(c.decrypt(STORED, "org", "id")).rejects.toThrow("Failed to decrypt");
    });

    test("a plaintext or malformed value is refused", async () => {
      const c = await withKey(KEY);
      for (const bad of ["", "s3cret", "v1.only", STORED.replace("v1.", "v2.")]) {
        await expect(c.decrypt(bad, "org", "id")).rejects.toThrow("Malformed");
      }
    });

    test("a missing or short key fails at boot", async () => {
      await expect((await withKey(undefined)).ready()).rejects.toThrow("ENCRYPTION_KEY is required");
      await expect((await withKey("c2hvcnQ=")).ready()).rejects.toThrow("must decode to 32 bytes");
      await (await withKey(KEY)).ready();
    });
  });
}
