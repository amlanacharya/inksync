import * as Y from "yjs";
import { transaction, type Db, type Tx } from "./database.ts";

const COMPACT_AFTER = 200;

// Appends and compaction take the same lock. Otherwise an update that commits late could fall behind the snapshot and be skipped.
const lock = (tx: Tx, pageId: string) => tx.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [pageId]);

export const isEmptyUpdate = (update: Uint8Array) => {
  const { structs, ds } = Y.decodeUpdate(update);
  return structs.length === 0 && ds.clients.size === 0;
};

// Every change to a page goes through here before anyone is told that it was saved.
export const appendUpdate = (db: Db, pageId: string, actorId: string, update: Uint8Array) =>
  transaction(db, async (tx) => {
    await lock(tx, pageId);
    await tx.query("insert into page_update (page_id, actor_id, payload) values ($1, $2, $3)", [pageId, actorId, Buffer.from(update)]);
  });

export const loadPage = async (db: Db | Tx, pageId: string): Promise<{ seq: string; updates: Uint8Array[] }> => {
  const { rows } = await db.query(
    `with base as (select seq, state from page_snapshot where page_id = $1)
     select seq, state as payload, 0 as part from base
     union all
     select seq, payload, 1 from page_update where page_id = $1 and seq > coalesce((select seq from base), 0)
     order by part, seq`, [pageId]);
  return { seq: rows.at(-1)?.seq ?? "0", updates: rows.map((r) => new Uint8Array(r.payload)) };
};

export const openDoc = async (db: Db | Tx, pageId: string): Promise<Y.Doc> => {
  const doc = new Y.Doc();
  (await loadPage(db, pageId)).updates.forEach((u) => Y.applyUpdate(doc, u));
  return doc;
};

export const compactPage = async (db: Db, pageId: string, threshold = COMPACT_AFTER): Promise<boolean> => {
  const { rows } = await db.query("select count(*)::int as waiting from page_update where page_id = $1", [pageId]);
  if (rows[0].waiting < threshold) return false;
  return transaction(db, async (tx) => {
    await lock(tx, pageId);
    const { seq, updates } = await loadPage(tx, pageId);
    const doc = new Y.Doc();
    updates.forEach((u) => Y.applyUpdate(doc, u));
    await tx.query(
      `insert into page_snapshot (page_id, seq, state) values ($1, $2, $3)
       on conflict (page_id) do update set seq = excluded.seq, state = excluded.state, updated_at = now()`,
      [pageId, seq, Buffer.from(Y.encodeStateAsUpdate(doc))]);
    await tx.query("delete from page_update where page_id = $1 and seq <= $2", [pageId, seq]);
    return true;
  });
};
