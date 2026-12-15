import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import { eq, and } from "drizzle-orm";
import * as schema from "./schema";
import { account, app } from "./schema";
import type { Account, AccountInsert, App } from "./schema";

const DATABASE_URL = process.env.DATABASE_URL || "postgres://rawtoh:rawtoh@localhost:10902/x";

const client = new SQL(DATABASE_URL);
export const db = drizzle(client, { schema });

export type { Account, AccountInsert, App };

export type { RawtohIdentity } from "@rawtoh/module-sdk";
import type { RawtohIdentity } from "@rawtoh/module-sdk";
import { decryptSecret, encryptSecret } from "../secret-crypto";

// ── X app (BYOK) ──

export async function getApp(orgId: string): Promise<App | null> {
  const [row] = await db.select().from(app).where(eq(app.orgId, orgId));
  return row ? { ...row, clientSecret: await decryptSecret(row.clientSecret, row.orgId, "x-app") } : null;
}

export async function setApp(orgId: string, clientId: string, clientSecret: string): Promise<void> {
  const values = { clientId, clientSecret: await encryptSecret(clientSecret, orgId, "x-app") };
  await db.insert(app).values({ orgId, ...values }).onConflictDoUpdate({ target: app.orgId, set: values });
}

// ── X Accounts ──

/**
 * `private_key` is stored encrypted, so every path that hands a row to the rest
 * of the app decrypts it here. Callers keep seeing plaintext.
 */
async function decryptRow(row: Account): Promise<Account> {
  if (!row.privateKey || !row.instanceId) return row;
  return { ...row, privateKey: await decryptSecret(row.privateKey, row.orgId, row.instanceId) };
}

export async function listAccounts(orgId: string): Promise<Account[]> {
  const rows = await db.select().from(account).where(eq(account.orgId, orgId));
  return Promise.all(rows.map(decryptRow));
}

export async function getAccount(accountId: string): Promise<Account | null> {
  const [row] = await db.select().from(account).where(eq(account.id, accountId));
  return row ? decryptRow(row) : null;
}

export async function getAccountByXUserId(orgId: string, xUserId: string): Promise<Account | null> {
  const [row] = await db.select().from(account).where(
    and(eq(account.orgId, orgId), eq(account.xUserId, xUserId))
  );
  return row ? decryptRow(row) : null;
}

export async function createAccount(values: AccountInsert): Promise<void> {
  const privateKey =
    values.privateKey && values.instanceId
      ? await encryptSecret(values.privateKey, values.orgId, values.instanceId)
      : values.privateKey;
  await db.insert(account).values({ ...values, privateKey });
}

export type XTokens = Pick<Account, "accessToken" | "refreshToken" | "expiresAt" | "scopes">;

export async function updateAccountTokens(accountId: string, tokens: XTokens): Promise<void> {
  await db.update(account).set(tokens).where(eq(account.id, accountId));
}

export async function setAccountIdentity(accountId: string, identity: RawtohIdentity): Promise<void> {
  const [row] = await db.select({ orgId: account.orgId }).from(account).where(eq(account.id, accountId));
  if (!row) return;
  await db.update(account).set({
    instanceId: identity.instanceId,
    privateKey: await encryptSecret(identity.privateKey, row.orgId, identity.instanceId),
  }).where(eq(account.id, accountId));
}

export async function deleteAccountIdentity(accountId: string): Promise<void> {
  await db.update(account).set({ instanceId: null, privateKey: null }).where(eq(account.id, accountId));
}

export async function deleteAccount(accountId: string): Promise<void> {
  await db.delete(account).where(eq(account.id, accountId));
}

export async function listAllAccounts(): Promise<Account[]> {
  const rows = await db.select().from(account);
  return Promise.all(rows.map(decryptRow));
}
