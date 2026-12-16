import { pgTable, text, integer, boolean, timestamp, uniqueIndex, primaryKey } from "drizzle-orm/pg-core";
import type { InferSelectModel, InferInsertModel } from "drizzle-orm";

export const board = pgTable("board", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  description: text("description").notNull().default(""),
  isDefault: boolean("is_default").notNull().default(false),
  image: text("image"),
  color: text("color"),
  objectFit: text("object_fit").default("cover"),
  objectPosition: text("object_position").default("center"),
  customCss: text("custom_css"),
  width: integer("width").notNull().default(5),
  height: integer("height").notNull().default(5),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("board_org_slug_uidx").on(t.orgId, t.slug),
]);

export const element = pgTable("element", {
  id: text("id").primaryKey(),
  boardId: text("board_id").notNull().references(() => board.id, { onDelete: "cascade" }),
  slug: text("slug"),
  type: text("type").notNull().default("button"),
  text: text("text").notNull().default(""),
  image: text("image"),
  color: text("color"),
  columnStart: integer("column_start").notNull(),
  columnEnd: integer("column_end").notNull(),
  rowStart: integer("row_start").notNull(),
  rowEnd: integer("row_end").notNull(),
  objectFit: text("object_fit").default("cover"),
  objectPosition: text("object_position").default("center"),
  customCss: text("custom_css"),
  targetBoardId: text("target_board_id"),
});

// Per-org Rawtoh identity. The private key is generated here and never sent
// anywhere, so this row is the module's whole credential store.
export const config = pgTable("config", {
  orgId: text("org_id").primaryKey(),
  instanceId: text("instance_id").notNull(),
  privateKey: text("private_key").notNull(),
});

export const tmpElement = pgTable("tmp_element", {
  orgId: text("org_id").notNull(),
  slug: text("slug").notNull(),
  text: text("text"),
  color: text("color"),
  image: text("image"),
}, (t) => [
  primaryKey({ columns: [t.orgId, t.slug] }),
]);

export const tmpBoard = pgTable("tmp_board", {
  orgId: text("org_id").notNull(),
  slug: text("slug").notNull(),
  color: text("color"),
  image: text("image"),
}, (t) => [
  primaryKey({ columns: [t.orgId, t.slug] }),
]);

export const session = pgTable("session", {
  sid: text("sid").primaryKey(),
  data: text("data").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

// Inferred types
export type Board = InferSelectModel<typeof board>;
export type BoardInsert = InferInsertModel<typeof board>;
export type Element = InferSelectModel<typeof element>;
export type ElementInsert = InferInsertModel<typeof element>;
export type TmpElement = InferSelectModel<typeof tmpElement>;
export type TmpBoard = InferSelectModel<typeof tmpBoard>;
export type Session = InferSelectModel<typeof session>;
