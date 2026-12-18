import { testEncryption } from "../../../../../packages/test-utils/encryption";

let copy = 0;
testEncryption(async () => {
  // The query string gives a fresh module, hence a fresh key cache.
  const m: typeof import("./identity-crypto") = await import(`./identity-crypto.ts?copy=${copy++}`);
  return { ready: m.assertIdentityEncryptionReady, encrypt: m.encryptPrivateKey, decrypt: m.decryptPrivateKey };
});
