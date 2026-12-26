import type { Pool, PoolClient } from "pg";
import * as Y from "yjs";

export const migrate = (db: Pool) => db.query(`
  create table if not exists doc_update (
    seq bigint generated always as identity primary key,
    doc text not null, actor text not null, payload bytea not null,
    created_at timestamptz not null default now());
  create index if not exists doc_update_doc on doc_update (doc, seq);
  create table if not exists doc_snapshot (doc text primary key, seq bigint not null, state bytea not null);
`);

export const isEmptyUpdate = (update: Uint8Array) => {
  const { structs, ds } = Y.decodeUpdate(update);
  return structs.length === 0 && ds.clients.size === 0;
};

// Resolves only once Postgres has committed, so the caller may acknowledge after it.
export const append = (db: Pool | PoolClient, doc: string, actor: string, update: Uint8Array) =>
  db.query("insert into doc_update (doc, actor, payload) values ($1, $2, $3)", [doc, actor, Buffer.from(update)]);

export const load = async (db: Pool | PoolClient, doc: string) => {
  const { rows } = await db.query(
    `select seq, state as payload, 0 as tail from doc_snapshot where doc = $1
     union all
     select seq, payload, 1 from doc_update
       where doc = $1 and seq > coalesce((select seq from doc_snapshot where doc = $1), 0)
     order by tail, seq`, [doc]);
  return {
    seq: rows.at(-1)?.seq ?? "0",
    state: rows.length ? Y.mergeUpdates(rows.map((r) => new Uint8Array(r.payload))) : null,
  };
};

// Identity values can commit out of order, so appends to one document are serialised by the same lock.
const lock = (tx: PoolClient, doc: string) => tx.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [doc]);

const transaction = async <T>(db: Pool, work: (tx: PoolClient) => Promise<T>) => {
  const tx = await db.connect();
  try {
    await tx.query("begin");
    const result = await work(tx);
    await tx.query("commit");
    return result;
  } catch (error) {
    await tx.query("rollback").catch(() => {});
    throw error;
  } finally {
    tx.release();
  }
};

export const appendOrdered = (db: Pool, doc: string, actor: string, update: Uint8Array) =>
  transaction(db, async (tx) => {
    await lock(tx, doc);
    await append(tx, doc, actor, update);
  });

export const compact = (db: Pool, doc: string) =>
  transaction(db, async (tx) => {
    await lock(tx, doc);
    const { seq, state } = await load(tx, doc);
    if (!state) return 0;
    await tx.query(
      `insert into doc_snapshot (doc, seq, state) values ($1, $2, $3)
       on conflict (doc) do update set seq = excluded.seq, state = excluded.state`, [doc, seq, Buffer.from(state)]);
    return (await tx.query("delete from doc_update where doc = $1 and seq <= $2", [doc, seq])).rowCount ?? 0;
  });
