import { testEncryption } from "../../../../../packages/test-utils/encryption";

let copy = 0;
testEncryption(async () => {
  // The query string gives a fresh module, hence a fresh key cache.
  const m: typeof import("./secret-crypto") = await import(`./secret-crypto.ts?copy=${copy++}`);
  return { ready: m.assertEncryptionReady, encrypt: m.encryptSecret, decrypt: m.decryptSecret };
});
