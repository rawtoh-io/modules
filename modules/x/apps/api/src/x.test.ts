import { expect, mock, test } from "bun:test";

const saved: unknown[] = [];
mock.module("./db", () => ({
  getApp: async () => ({ orgId: "org", clientId: "cid", clientSecret: "secret" }),
  updateAccountTokens: async (_id: string, tokens: unknown) => void saved.push(tokens),
}));

const { XClient } = await import("./x");

test("concurrent calls on an expired token share a single refresh", async () => {
  let refreshes = 0;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (url.endsWith("/oauth2/token")) {
      refreshes++;
      expect(new URLSearchParams(String(init?.body)).get("refresh_token")).toBe("r1");
      expect(new Headers(init?.headers).get("Authorization")).toBe(`Basic ${btoa("cid:secret")}`);
      return Response.json({ access_token: "a2", refresh_token: "r2", expires_in: 7200, scope: "tweet.read" });
    }
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer a2");
    return Response.json({ data: { id: "1", text: "hi" } });
  }) as typeof fetch;

  const x = new XClient({
    id: "acc", orgId: "org", xUserId: "42", accessToken: "a1", refreshToken: "r1", expiresAt: 0,
  } as never);

  const results = await Promise.all([x.request("GET", "/tweets/1"), x.request("GET", "/tweets/2")]);

  expect(refreshes).toBe(1);
  expect(saved).toHaveLength(1);
  expect(results[0]).toEqual({ id: "1", text: "hi" });
});
