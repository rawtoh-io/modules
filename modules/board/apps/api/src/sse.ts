type Listener = (event: string, data: string) => void;

// boardId -> set of listeners
const boardSubscribers = new Map<string, Set<Listener>>();
// orgId -> set of listeners (for tmp updates that affect all boards in an org)
const orgSubscribers = new Map<string, Set<Listener>>();

export function subscribe(orgId: string, boardId: string, listener: Listener): () => void {
  let boardSet = boardSubscribers.get(boardId);
  if (!boardSet) {
    boardSet = new Set();
    boardSubscribers.set(boardId, boardSet);
  }
  boardSet.add(listener);

  let orgSet = orgSubscribers.get(orgId);
  if (!orgSet) {
    orgSet = new Set();
    orgSubscribers.set(orgId, orgSet);
  }
  orgSet.add(listener);

  return () => {
    boardSet!.delete(listener);
    if (boardSet!.size === 0) boardSubscribers.delete(boardId);
    orgSet!.delete(listener);
    if (orgSet!.size === 0) orgSubscribers.delete(orgId);
  };
}

export function broadcast(orgId: string, boardId: string, event: string, data: unknown): void {
  const set = boardSubscribers.get(boardId);
  if (!set || set.size === 0) return;
  const json = JSON.stringify(data);
  for (const listener of set) {
    listener(event, json);
  }
}

export function broadcastTmp(orgId: string, slug: string, fields: Record<string, unknown>): void {
  const set = orgSubscribers.get(orgId);
  if (!set || set.size === 0) return;
  const json = JSON.stringify({ slug, ...fields });
  for (const listener of set) {
    listener("tmp.updated", json);
  }
}

export function broadcastBoardTmp(orgId: string, slug: string, fields: Record<string, unknown>): void {
  const set = orgSubscribers.get(orgId);
  if (!set || set.size === 0) return;
  const json = JSON.stringify({ slug, ...fields });
  for (const listener of set) {
    listener("board_tmp.updated", json);
  }
}
