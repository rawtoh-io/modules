import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import type { InferSelectModel, InferInsertModel } from "drizzle-orm";

// One row per Discord server the Rawtoh bot was added to. The bot token is
// global (env), so nothing Discord-side is stored here.
export const account = pgTable("account", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  // Rawtoh module instance this account drives, and the Ed25519 private key it
  // proves ownership of. Generated here at enrollment; the hub only ever sees
  // the public half. Null until the account is enrolled.
  instanceId: text("instance_id"),
  privateKey: text("private_key"),
  // Unique across orgs: gateway events are routed by guild, so a server
  // belongs to exactly one org.
  guildId: text("guild_id").notNull().unique(),
  guildName: text("guild_name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const session = pgTable("session", {
  sid: text("sid").primaryKey(),
  data: text("data").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export type Account = InferSelectModel<typeof account>;
export type AccountInsert = InferInsertModel<typeof account>;
export type Session = InferSelectModel<typeof session>;
