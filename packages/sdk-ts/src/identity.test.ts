import { describe, expect, test } from "bun:test"
import { fromBase64Url, toBase64Url } from "./base64url"
import { signChallenge } from "./identity"

// The signed bytes are the contract with the hub's `packages/module-auth`.
describe("signChallenge", () => {
  test("produces a signature the hub can verify over the v1 format", async () => {
    const pair = (await crypto.subtle.generateKey("Ed25519", true, [
      "sign",
      "verify",
    ])) as CryptoKeyPair
    const identity = {
      instanceId: "inst_123",
      privateKey: toBase64Url(
        new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey))
      ),
    }

    const signature = fromBase64Url(await signChallenge(identity, "n0nce"))
    expect(signature.length).toBe(64)

    const message = new TextEncoder().encode(
      "rawtoh-module-register:v1\ninst_123\nn0nce"
    )
    expect(
      await crypto.subtle.verify("Ed25519", pair.publicKey, signature, message)
    ).toBe(true)
    expect(
      await crypto.subtle.verify(
        "Ed25519",
        pair.publicKey,
        signature,
        new TextEncoder().encode("rawtoh-module-register:v1\ninst_123\nother")
      )
    ).toBe(false)
  })
})

// Shared with the hub: rawtoh-io/app packages/module-auth/test-vectors.json.
import vectors from "@rawtoh/test-vectors/module-register.json"

describe("signChallenge against the hub's vectors", () => {
  test("signs the vector message byte for byte", async () => {
    // The TS SDK stores PKCS#8: the fixed seed behind the standard prefix.
    const pkcs8 = new Uint8Array([
      0x30,
      0x2e,
      0x02,
      0x01,
      0x00,
      0x30,
      0x05,
      0x06,
      0x03,
      0x2b,
      0x65,
      0x70,
      0x04,
      0x22,
      0x04,
      0x20,
      ...fromBase64Url(vectors.seed),
    ])
    const signature = await signChallenge(
      { instanceId: vectors.instance_id, privateKey: toBase64Url(pkcs8) },
      vectors.nonce
    )
    expect(signature).toBe(vectors.signature)
  })

  test("encodes like the hub: unpadded base64url", () => {
    expect(toBase64Url(fromBase64Url(vectors.public_key))).toBe(
      vectors.public_key
    )
    expect(toBase64Url(fromBase64Url(vectors.signature))).toBe(
      vectors.signature
    )
  })
})
