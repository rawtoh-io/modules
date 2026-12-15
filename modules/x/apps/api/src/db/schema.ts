import { pgTable, text, bigint, timestamp } from "drizzle-orm/pg-core";
import type { InferSelectModel, InferInsertModel } from "drizzle-orm";

// BYOK: each org brings its own X app. The secret is stored encrypted.
export const app = pgTable("app", {
  orgId: text("org_id").primaryKey(),
  clientId: text("client_id").notNull(),
  clientSecret: text("client_secret").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  // Rawtoh module instance this account drives, and the Ed25519 private key it
  // proves ownership of. Generated here at enrollment; the hub only ever sees
  // the public half. Null until the account is enrolled.
  instanceId: text("instance_id"),
  privateKey: text("private_key"),
  xUserId: text("x_user_id").notNull(),
  xUsername: text("x_username").notNull(),
  xName: text("x_name").notNull(),
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token"),
  scopes: text("scopes").notNull().default(""),
  expiresAt: bigint("expires_at", { mode: "number" }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const session = pgTable("session", {
  sid: text("sid").primaryKey(),
  data: text("data").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export type App = InferSelectModel<typeof app>;
export type Account = InferSelectModel<typeof account>;
export type AccountInsert = InferInsertModel<typeof account>;
export type Session = InferSelectModel<typeof session>;
