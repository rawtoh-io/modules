import { JSONRPCErrorException } from "json-rpc-2.0";
import type { WsClient } from "@rawtoh/module-sdk";
import type { XClient } from "./x";

type User = { id: string; username: string; name: string };
type Post = { id: string; text: string };

function rpcWrap<T>(fn: () => Promise<T>, errorPrefix: string): Promise<T> {
  return fn().catch((err) => {
    if (err instanceof JSONRPCErrorException) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    throw new JSONRPCErrorException(`${errorPrefix}: ${msg}`, -32000);
  });
}

function required<T>(value: T | undefined, name: string): T {
  if (value === undefined || value === null || value === "") {
    throw new JSONRPCErrorException(`Missing required param: ${name}`, -32602);
  }
  return value;
}

export function registerMethods(client: WsClient, x: XClient) {
  const me = encodeURIComponent(x.userId);
  const add = <P>(name: string, errorPrefix: string, fn: (params: P) => Promise<unknown>) =>
    client.rpc.addMethod(name, (params: P) => rpcWrap(() => fn(params ?? ({} as P)), errorPrefix));

  const resolveUserId = async (user_id?: string, username?: string) =>
    user_id ?? (await x.request<User>("GET", `/users/by/username/${encodeURIComponent(required(username, "user_id or username"))}`)).id;

  client.rpc.addMethod("ping", () => ({ pong: true }));

  // ── Users ──
  add("user.me", "Failed to get user", () => x.request<User>("GET", "/users/me"));

  add<{ username?: string }>("user.get_by_username", "Failed to get user", ({ username }) =>
    x.request<User>("GET", `/users/by/username/${encodeURIComponent(required(username, "username"))}?user.fields=description,public_metrics,profile_image_url`),
  );

  // ── Posts ──
  add<{ text?: string; reply_to?: string; quote_id?: string }>("post.create", "Failed to create post", ({ text, reply_to, quote_id }) =>
    x.request<Post>("POST", "/tweets", {
      text: required(text, "text"),
      ...(reply_to ? { reply: { in_reply_to_tweet_id: reply_to } } : {}),
      ...(quote_id ? { quote_tweet_id: quote_id } : {}),
    }),
  );

  add<{ id?: string }>("post.get", "Failed to get post", ({ id }) =>
    x.request("GET", `/tweets/${encodeURIComponent(required(id, "id"))}?tweet.fields=created_at,public_metrics,author_id,conversation_id`),
  );

  add<{ id?: string }>("post.delete", "Failed to delete post", async ({ id }) => {
    await x.request("DELETE", `/tweets/${encodeURIComponent(required(id, "id"))}`);
    return { ok: true };
  });

  add<{ id?: string }>("post.like", "Failed to like post", async ({ id }) => {
    await x.request("POST", `/users/${me}/likes`, { tweet_id: required(id, "id") });
    return { ok: true };
  });

  add<{ id?: string }>("post.unlike", "Failed to unlike post", async ({ id }) => {
    await x.request("DELETE", `/users/${me}/likes/${encodeURIComponent(required(id, "id"))}`);
    return { ok: true };
  });

  add<{ id?: string }>("post.repost", "Failed to repost", async ({ id }) => {
    await x.request("POST", `/users/${me}/retweets`, { tweet_id: required(id, "id") });
    return { ok: true };
  });

  add<{ id?: string }>("post.unrepost", "Failed to undo repost", async ({ id }) => {
    await x.request("DELETE", `/users/${me}/retweets/${encodeURIComponent(required(id, "id"))}`);
    return { ok: true };
  });

  // ── Direct messages ──
  add<{ text?: string; user_id?: string; username?: string }>("dm.send", "Failed to send DM", async ({ text, user_id, username }) => {
    const participant = await resolveUserId(user_id, username);
    return x.request("POST", `/dm_conversations/with/${encodeURIComponent(participant)}/messages`, { text: required(text, "text") });
  });
}
