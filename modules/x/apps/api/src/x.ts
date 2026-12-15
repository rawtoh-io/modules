import { getApp, updateAccountTokens, type Account, type App, type XTokens } from "./db";

const API_URL = "https://api.x.com/2";
export const X_AUTHORIZE_URL = "https://x.com/i/oauth2/authorize";

/** Token endpoint call shared by the code exchange and the refresh. */
export async function requestToken(app: App, params: Record<string, string>): Promise<XTokens> {
  const res = await fetch(`${API_URL}/oauth2/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${btoa(`${app.clientId}:${app.clientSecret}`)}`,
    },
    body: new URLSearchParams(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(`X token request failed (${res.status}): ${data.error_description ?? data.error ?? "no access token"}`);
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? null,
    expiresAt: Date.now() + (data.expires_in ?? 7200) * 1000,
    scopes: data.scope ?? "",
  };
}

/** Bare GET with a fresh access token, before any account row exists. */
export async function fetchMe(accessToken: string): Promise<{ id: string; username: string; name: string }> {
  const res = await fetch(`${API_URL}/users/me`, { headers: { Authorization: `Bearer ${accessToken}` } });
  const body = (await res.json()) as { data?: { id: string; username: string; name: string } };
  if (!res.ok || !body.data) throw new Error(`Failed to fetch X user (${res.status})`);
  return body.data;
}

export class XClient {
  private tokens: XTokens;
  private refreshing: Promise<void> | null = null;

  constructor(private readonly account: Account) {
    this.tokens = account;
  }

  get userId(): string {
    return this.account.xUserId;
  }

  async request<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
    if (this.tokens.expiresAt - 60_000 < Date.now()) await this.refresh();
    let res = await this.send(method, path, body);
    if (res.status === 401) {
      await this.refresh();
      res = await this.send(method, path, body);
    }
    const data = (await res.json().catch(() => null)) as
      | { data?: T; detail?: string; title?: string; errors?: Array<{ message?: string; detail?: string }> }
      | null;
    if (!res.ok) {
      const msg = data?.detail ?? data?.errors?.[0]?.message ?? data?.errors?.[0]?.detail ?? data?.title ?? res.statusText;
      throw new Error(`X API ${res.status}: ${msg}`);
    }
    return data?.data as T;
  }

  private send(method: string, path: string, body?: unknown): Promise<Response> {
    return fetch(`${API_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.tokens.accessToken}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  // X refresh tokens are single-use: two concurrent refreshes would burn the
  // token and log the account out, so every caller shares one in-flight refresh.
  // ponytail: per-process lock, needs a DB lock if the API ever runs >1 replica.
  private refresh(): Promise<void> {
    this.refreshing ??= this.doRefresh().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  private async doRefresh(): Promise<void> {
    if (!this.tokens.refreshToken) throw new Error("No refresh token — reconnect the X account");
    // Read on each refresh so a credentials update in the UI applies without a restart.
    const app = await getApp(this.account.orgId);
    if (!app) throw new Error("X app credentials are not configured for this organization");
    this.tokens = await requestToken(app, {
      grant_type: "refresh_token",
      refresh_token: this.tokens.refreshToken,
    });
    await updateAccountTokens(this.account.id, this.tokens);
  }
}
