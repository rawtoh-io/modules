import { pgTable, text, timestamp, unique } from "drizzle-orm/pg-core";
import type { InferInsertModel, InferSelectModel } from "drizzle-orm";

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  // One cron config per org.
  orgId: text("org_id").notNull().unique(),
  name: text("name").notNull(),
  // Rawtoh module instance this account drives, and the Ed25519 private key it
  // proves ownership of. Generated here at enrollment; the hub only ever sees
  // the public half. Null until the account is enrolled.
  instanceId: text("instance_id"),
  privateKey: text("private_key"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const cron = pgTable(
  "cron",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id")
      .notNull()
      .references(() => account.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    schedule: text("schedule").notNull(),
    timezone: text("timezone").notNull().default("UTC"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("cron_account_id_name_unique").on(t.accountId, t.name)],
);

export const session = pgTable("session", {
  sid: text("sid").primaryKey(),
  data: text("data").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export type Account = InferSelectModel<typeof account>;
export type AccountInsert = InferInsertModel<typeof account>;
export type Cron = InferSelectModel<typeof cron>;
export type CronInsert = InferInsertModel<typeof cron>;
export type Session = InferSelectModel<typeof session>;
