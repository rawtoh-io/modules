import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import { eq, and, asc, desc, ne } from "drizzle-orm";
import * as schema from "./schema";
import { board, element, config, tmpElement, tmpBoard } from "./schema";
import type { Board, BoardInsert, Element, ElementInsert, TmpElement, TmpBoard } from "./schema";

const DATABASE_URL = process.env.DATABASE_URL || "postgres://localhost:5432/board";

const client = new SQL(DATABASE_URL);
export const db = drizzle(client, { schema });

// Re-export types
export type { Board, BoardInsert, Element, ElementInsert, TmpElement, TmpBoard };

// --- Config ---

export type { RawtohIdentity } from "@rawtoh/module-sdk";
import type { RawtohIdentity } from "@rawtoh/module-sdk";
import { decryptPrivateKey, encryptPrivateKey } from "../identity-crypto";

export async function getIdentity(orgId: string): Promise<RawtohIdentity | null> {
  const [row] = await db.select({ instanceId: config.instanceId, privateKey: config.privateKey }).from(config).where(eq(config.orgId, orgId));
  if (!row) return null;
  return {
    instanceId: row.instanceId,
    privateKey: await decryptPrivateKey(row.privateKey, orgId, row.instanceId),
  };
}

export async function setIdentity(orgId: string, identity: RawtohIdentity): Promise<void> {
  const privateKey = await encryptPrivateKey(identity.privateKey, orgId, identity.instanceId);
  await db.insert(config).values({ orgId, instanceId: identity.instanceId, privateKey }).onConflictDoUpdate({
    target: config.orgId,
    set: { instanceId: identity.instanceId, privateKey },
  });
}

export async function deleteIdentity(orgId: string): Promise<void> {
  await db.delete(config).where(eq(config.orgId, orgId));
}

export async function listAllConfigs(): Promise<Array<{ orgId: string } & RawtohIdentity>> {
  const rows = await db.select().from(config).where(and(ne(config.orgId, ""), ne(config.instanceId, "")));
  return Promise.all(
    rows.map(async (r) => ({
      orgId: r.orgId,
      instanceId: r.instanceId,
      privateKey: await decryptPrivateKey(r.privateKey, r.orgId, r.instanceId),
    }))
  );
}

// --- Tmp Element ---

export async function getTmpData(orgId: string): Promise<Map<string, TmpElement>> {
  const rows = await db.select().from(tmpElement).where(eq(tmpElement.orgId, orgId));
  const map = new Map<string, TmpElement>();
  for (const row of rows) {
    map.set(row.slug, row);
  }
  return map;
}

export async function setTmpField(
  orgId: string,
  slug: string,
  field: "text" | "color" | "image",
  value: string | undefined
): Promise<void> {
  const values = { orgId, slug, text: null as string | null, color: null as string | null, image: null as string | null };
  values[field] = value ?? null;
  await db.insert(tmpElement).values(values).onConflictDoUpdate({
    target: [tmpElement.orgId, tmpElement.slug],
    set: { [field]: value ?? null },
  });
}

export async function clearTmpData(orgId: string): Promise<void> {
  await db.delete(tmpElement).where(eq(tmpElement.orgId, orgId));
  await db.delete(tmpBoard).where(eq(tmpBoard.orgId, orgId));
}

// --- Tmp Board ---

export async function getTmpBoardData(orgId: string): Promise<Map<string, TmpBoard>> {
  const rows = await db.select().from(tmpBoard).where(eq(tmpBoard.orgId, orgId));
  const map = new Map<string, TmpBoard>();
  for (const row of rows) {
    map.set(row.slug, row);
  }
  return map;
}

export async function setTmpBoardField(
  orgId: string,
  slug: string,
  field: "color" | "image",
  value: string | undefined
): Promise<void> {
  const values = { orgId, slug, color: null as string | null, image: null as string | null };
  values[field] = value ?? null;
  await db.insert(tmpBoard).values(values).onConflictDoUpdate({
    target: [tmpBoard.orgId, tmpBoard.slug],
    set: { [field]: value ?? null },
  });
}

// --- Boards ---

export async function listBoards(orgId: string): Promise<Board[]> {
  return db.select().from(board)
    .where(eq(board.orgId, orgId))
    .orderBy(desc(board.isDefault), asc(board.name));
}

export async function getDefaultBoard(orgId: string): Promise<Board | null> {
  const [row] = await db.select().from(board)
    .where(eq(board.orgId, orgId))
    .orderBy(desc(board.isDefault), asc(board.name))
    .limit(1);
  return row ?? null;
}

export async function getBoard(boardId: string): Promise<Board | null> {
  const [row] = await db.select().from(board).where(eq(board.id, boardId));
  return row ?? null;
}

export async function getBoardBySlug(orgId: string, slug: string): Promise<Board | null> {
  const [row] = await db.select().from(board).where(and(eq(board.orgId, orgId), eq(board.slug, slug)));
  return row ?? null;
}

export async function createBoard(b: BoardInsert): Promise<void> {
  await db.insert(board).values(b);
}

export async function updateBoard(b: Board): Promise<void> {
  await db.update(board).set({
    name: b.name,
    slug: b.slug,
    description: b.description,
    isDefault: b.isDefault,
    image: b.image,
    color: b.color,
    objectFit: b.objectFit,
    objectPosition: b.objectPosition,
    customCss: b.customCss,
    width: b.width,
    height: b.height,
    updatedAt: new Date(),
  }).where(eq(board.id, b.id));
}

export async function deleteBoard(boardId: string): Promise<void> {
  await db.delete(board).where(eq(board.id, boardId));
}

// --- Elements ---

export async function listElements(boardId: string): Promise<Element[]> {
  return db.select().from(element)
    .where(eq(element.boardId, boardId))
    .orderBy(asc(element.rowStart), asc(element.columnStart));
}

export async function getElement(elementId: string): Promise<Element | null> {
  const [row] = await db.select().from(element).where(eq(element.id, elementId));
  return row ?? null;
}

export async function createElement(e: ElementInsert): Promise<void> {
  await db.insert(element).values(e);
}

export async function updateElement(e: Element): Promise<void> {
  await db.update(element).set({
    slug: e.slug,
    type: e.type,
    text: e.text,
    image: e.image,
    color: e.color,
    columnStart: e.columnStart,
    columnEnd: e.columnEnd,
    rowStart: e.rowStart,
    rowEnd: e.rowEnd,
    objectFit: e.objectFit,
    objectPosition: e.objectPosition,
    customCss: e.customCss,
    targetBoardId: e.targetBoardId,
  }).where(eq(element.id, e.id));
}

export async function deleteElement(elementId: string): Promise<void> {
  await db.delete(element).where(eq(element.id, elementId));
}
