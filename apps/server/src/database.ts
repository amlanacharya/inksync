import pg from "pg";

export type Db = pg.Pool;
export type Tx = pg.PoolClient;

export const connect = (url: string): Db => {
  const db = new pg.Pool({ connectionString: url, max: 20, connectionTimeoutMillis: 5_000 });
  // An idle connection that breaks must not stop the server. The next query reports the problem.
  db.on("error", () => {});
  return db;
};

export const transaction = async <T>(db: Db, work: (tx: Tx) => Promise<T>): Promise<T> => {
  const tx = await db.connect();
  let broken: Error | undefined;
  try {
    await tx.query("begin");
    const result = await work(tx);
    await tx.query("commit");
    return result;
  } catch (error) {
    await tx.query("rollback").catch((e: Error) => { broken = e; });
    throw error;
  } finally {
    tx.release(broken);
  }
};

const MIGRATIONS = [`
  create table notebook (
    id uuid primary key default gen_random_uuid(),
    owner_id text not null references "user" (id) on delete cascade,
    title text not null, created_at timestamptz not null default now(),
    archived_at timestamptz, deleted_at timestamptz);
  create index notebook_owner on notebook (owner_id);
  create table page (
    id uuid primary key default gen_random_uuid(),
    notebook_id uuid not null references notebook (id) on delete cascade,
    title text not null, position integer not null, created_at timestamptz not null default now(),
    archived_at timestamptz, deleted_at timestamptz,
    unique (notebook_id, position));
  create table page_update (
    seq bigint generated always as identity primary key,
    page_id uuid not null references page (id) on delete cascade,
    actor_id text not null, payload bytea not null, created_at timestamptz not null default now());
  create index page_update_page on page_update (page_id, seq);
  create table page_snapshot (
    page_id uuid primary key references page (id) on delete cascade,
    seq bigint not null, state bytea not null, updated_at timestamptz not null default now());
`, `
  create table asset (
    notebook_id uuid not null references notebook (id) on delete cascade,
    path text not null, bytes bytea not null, primary key (notebook_id, path));
  create table history (
    notebook_id uuid primary key references notebook (id) on delete cascade,
    fingerprint text not null, commit_id text, committed_at timestamptz, problem text);
  create table page_text (
    page_id uuid primary key references page (id) on delete cascade,
    seq bigint not null, body text not null);
`];

export const migrate = (db: Db) =>
  transaction(db, async (tx) => {
    await tx.query("select pg_advisory_xact_lock(727001)");
    await tx.query("create table if not exists schema_version (version integer primary key, applied_at timestamptz not null default now())");
    const { rows } = await tx.query("select coalesce(max(version), 0) as version from schema_version");
    for (const [i, sql] of MIGRATIONS.entries()) {
      if (i < rows[0].version) continue;
      await tx.query(sql);
      await tx.query("insert into schema_version (version) values ($1)", [i + 1]);
    }
  });
