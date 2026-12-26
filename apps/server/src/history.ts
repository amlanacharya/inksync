import { createHash } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { exportNotebook } from "@inksync/content";
import { transaction, type Db } from "./database.ts";
import { advance, createCommit, git, head, readFiles } from "./git.ts";
import { collect } from "./transfer.ts";

// Changes when, and only when, something in the notebook's export could have changed.
const FINGERPRINT = `
  select n.id, md5(concat_ws('|', n.title, (select string_agg(concat_ws(',', p.id, p.title, p.position,
    greatest((select max(seq) from page_update u where u.page_id = p.id), (select seq from page_snapshot s where s.page_id = p.id))), ';' order by p.position)
    from page p where p.notebook_id = n.id and p.deleted_at is null))) as fingerprint
  from notebook n where n.deleted_at is null`;

export const repositoryOf = (dataDir: string, notebookId: string) => join(dataDir, "repositories", `${notebookId}.git`);
export const removeRepository = (dataDir: string, notebookId: string) => rm(repositoryOf(dataDir, notebookId), { recursive: true, force: true });

const open = async (dataDir: string, notebookId: string) => {
  const dir = repositoryOf(dataDir, notebookId);
  await mkdir(dir, { recursive: true });
  const run = git(dir);
  const made = await run(["init", "--bare", "--initial-branch=main", "--quiet"]);
  if (made.code !== 0) throw new Error(made.err);
  return run;
};

// Safe to stop at any step and run again: a commit is made only when the files differ from the last one.
export const snapshot = (db: Db, dataDir: string, notebookId: string, fingerprint: string): Promise<boolean> =>
  transaction(db, async (tx) => {
    const locked = (await tx.query("select pg_try_advisory_xact_lock(hashtextextended($1, 1)) as ok", [notebookId])).rows[0].ok;
    if (!locked) return false;
    const run = await open(dataDir, notebookId);
    const previous = await head(run);
    const before = previous ? await readFiles(run, previous) : {};
    const content = await collect(tx, notebookId);
    const { files, warnings } = exportNotebook(content, before);
    // A page that cannot be written faithfully holds back the whole commit.
    if (warnings.length) throw new Error(warnings[0]);
    const same = previous && Object.keys(files).length === Object.keys(before).length && Object.entries(files).every(([path, bytes]) => before[path]?.equals(bytes));
    let commit = previous;
    if (!same) {
      const revision = { id: createHash("sha256").update(fingerprint).digest("hex").slice(0, 32), message: previous ? `Update ${content.title}` : `Create ${content.title}`, at: new Date() };
      commit = await createCommit(run, Object.fromEntries(Object.entries(files).map(([path, bytes]) => [path, Buffer.from(bytes)])), revision, previous ? [previous] : []);
      await advance(run, commit, previous);
    }
    await tx.query(
      `insert into history (notebook_id, fingerprint, commit_id, committed_at, problem) values ($1, $2, $3, now(), null)
       on conflict (notebook_id) do update set fingerprint = excluded.fingerprint, commit_id = excluded.commit_id, committed_at = excluded.committed_at, problem = null`,
      [notebookId, fingerprint, commit]);
    return !same;
  });

export const snapshotChanged = async (db: Db, dataDir: string, log: (notebookId: string, error: Error) => void) => {
  const { rows } = await db.query(
    `select current.id, current.fingerprint from (${FINGERPRINT}) current left join history h on h.notebook_id = current.id
     where h.fingerprint is distinct from current.fingerprint`);
  for (const { id, fingerprint } of rows) {
    await snapshot(db, dataDir, id, fingerprint).catch(async (error: Error) => {
      log(id, error);
      // The old fingerprint is kept, so the next round tries again.
      await db.query(
        `insert into history (notebook_id, fingerprint, problem) values ($1, '', $2) on conflict (notebook_id) do update set problem = excluded.problem`,
        [id, error.message.slice(0, 300)]).catch(() => {});
    });
  }
};

export const historyOf = async (db: Db, notebookId: string) => {
  const { rows } = await db.query(
    `select h.commit_id as commit, h.committed_at as "committedAt", h.problem, h.fingerprint is distinct from current.fingerprint as pending
     from (${FINGERPRINT}) current left join history h on h.notebook_id = current.id where current.id = $1`, [notebookId]);
  return rows[0];
};
