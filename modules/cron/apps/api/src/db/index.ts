import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import { and, asc, eq } from "drizzle-orm";
import * as schema from "./schema";
import { account, cron } from "./schema";
import type { Account, AccountInsert, Cron, CronInsert } from "./schema";

const DATABASE_URL = process.env.DATABASE_URL || "postgres://rawtoh:rawtoh@localhost:10802/cron";

const client = new SQL(DATABASE_URL);
export const db = drizzle(client, { schema });

export type { Account, AccountInsert, Cron, CronInsert };

export type { RawtohIdentity } from "@rawtoh/module-sdk";
import type { RawtohIdentity } from "@rawtoh/module-sdk";
import { decryptPrivateKey, encryptPrivateKey } from "../identity-crypto";

// ── Cron Accounts ──

/**
 * `private_key` is stored encrypted, so every path that hands a row to the rest
 * of the app decrypts it here. Callers keep seeing plaintext.
 */
async function decryptRow(row: Account): Promise<Account> {
  if (!row.privateKey || !row.instanceId) return row;
  return { ...row, privateKey: await decryptPrivateKey(row.privateKey, row.orgId, row.instanceId) };
}

export async function listAccounts(orgId: string): Promise<Account[]> {
  const rows = await db.select().from(account).where(eq(account.orgId, orgId));
  return Promise.all(rows.map(decryptRow));
}

export async function getAccount(accountId: string): Promise<Account | null> {
  const [row] = await db.select().from(account).where(eq(account.id, accountId));
  return row ? decryptRow(row) : null;
}

export async function createAccount(values: AccountInsert): Promise<void> {
  const privateKey =
    values.privateKey && values.instanceId
      ? await encryptPrivateKey(values.privateKey, values.orgId, values.instanceId)
      : values.privateKey;
  await db.insert(account).values({ ...values, privateKey });
}

export async function setAccountIdentity(accountId: string, identity: RawtohIdentity): Promise<void> {
  const [row] = await db.select({ orgId: account.orgId }).from(account).where(eq(account.id, accountId));
  if (!row) return;
  await db
    .update(account)
    .set({
      instanceId: identity.instanceId,
      privateKey: await encryptPrivateKey(identity.privateKey, row.orgId, identity.instanceId),
    })
    .where(eq(account.id, accountId));
}

export async function deleteAccountIdentity(accountId: string): Promise<void> {
  await db
    .update(account)
    .set({ instanceId: null, privateKey: null })
    .where(eq(account.id, accountId));
}

export async function deleteAccount(accountId: string): Promise<void> {
  await db.delete(account).where(eq(account.id, accountId));
}

export async function listAllAccounts(): Promise<Account[]> {
  const rows = await db.select().from(account);
  return Promise.all(rows.map(decryptRow));
}

// ── Crons ──

export async function listCrons(accountId: string): Promise<Cron[]> {
  return db.select().from(cron).where(eq(cron.accountId, accountId)).orderBy(asc(cron.createdAt));
}

export async function listAllCrons(): Promise<Cron[]> {
  return db.select().from(cron);
}

export async function getCron(accountId: string, cronId: string): Promise<Cron | null> {
  const [row] = await db
    .select()
    .from(cron)
    .where(and(eq(cron.id, cronId), eq(cron.accountId, accountId)));
  return row ?? null;
}

export async function createCron(values: CronInsert): Promise<Cron> {
  const [row] = await db.insert(cron).values(values).returning();
  return row;
}

export async function updateCron(
  cronId: string,
  patch: Pick<Cron, "name" | "schedule" | "timezone">,
): Promise<Cron> {
  const [row] = await db.update(cron).set(patch).where(eq(cron.id, cronId)).returning();
  return row;
}

export async function deleteCron(cronId: string): Promise<void> {
  await db.delete(cron).where(eq(cron.id, cronId));
}
