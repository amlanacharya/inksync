import { RECOVERY_DAYS, type Change, type Item, type Notebook, type NotebookDetail } from "@inksync/shared";
import { transaction, type Db } from "./database.ts";

export type Role = "owner";
const FIELDS = `id, title, archived_at as "archivedAt", deleted_at as "deletedAt"`;

// The only place that decides who may use a notebook. A missing notebook and one that belongs to somebody else look the same.
export const roleInNotebook = async (db: Db, userId: string, notebookId: string): Promise<Role | null> => {
  const { rowCount } = await db.query("select from notebook where id = $1 and owner_id = $2", [notebookId, userId]);
  return rowCount ? "owner" : null;
};

export const notebookOfPage = async (db: Db, pageId: string): Promise<string | null> =>
  (await db.query("select notebook_id from page where id = $1", [pageId])).rows[0]?.notebook_id ?? null;

// Deleted pages, and pages in deleted notebooks, cannot be opened until they are recovered.
export const canEditPage = async (db: Db, userId: string, pageId: string): Promise<boolean> => {
  const { rows } = await db.query(
    `select page.notebook_id from page join notebook on notebook.id = page.notebook_id
     where page.id = $1 and page.deleted_at is null and notebook.deleted_at is null`, [pageId]);
  return rows[0] ? (await roleInNotebook(db, userId, rows[0].notebook_id)) !== null : false;
};

export const listNotebooks = async (db: Db, userId: string): Promise<Notebook[]> =>
  (await db.query(
    `select ${FIELDS}, (select count(*)::int from page where notebook_id = notebook.id and deleted_at is null) as "pageCount"
     from notebook where owner_id = $1 order by created_at desc`, [userId])).rows;

export const createNotebook = (db: Db, userId: string, title: string): Promise<{ notebook: Item; page: Item }> =>
  transaction(db, async (tx) => {
    const notebook: Item = (await tx.query(`insert into notebook (owner_id, title) values ($1, $2) returning ${FIELDS}`, [userId, title])).rows[0];
    const page: Item = (await tx.query(`insert into page (notebook_id, title, position) values ($1, 'Page 1', 1) returning ${FIELDS}`, [notebook.id])).rows[0];
    return { notebook, page };
  });

export const readNotebook = async (db: Db, id: string): Promise<NotebookDetail> => {
  const [notebook, pages] = await Promise.all([
    db.query(`select ${FIELDS} from notebook where id = $1`, [id]),
    db.query(`select ${FIELDS} from page where notebook_id = $1 order by position`, [id]),
  ]);
  return { ...notebook.rows[0], pages: pages.rows };
};

export const createPage = (db: Db, notebookId: string, title: string): Promise<Item> =>
  transaction(db, async (tx) => {
    await tx.query("select from notebook where id = $1 for update", [notebookId]);
    return (await tx.query(
      `insert into page (notebook_id, title, position)
       values ($1, $2, (select coalesce(max(position), 0) + 1 from page where notebook_id = $1)) returning ${FIELDS}`, [notebookId, title])).rows[0];
  });

export const change = async (db: Db, table: "notebook" | "page", id: string, { title, archived, deleted }: Change): Promise<Item> =>
  (await db.query(
    `update ${table} set
       title = coalesce($2, title),
       archived_at = case when $3::boolean is null then archived_at when $3 then coalesce(archived_at, now()) end,
       deleted_at = case when $4::boolean is null then deleted_at when $4 then coalesce(deleted_at, now()) end
     where id = $1 returning ${FIELDS}`, [id, title ?? null, archived ?? null, deleted ?? null])).rows[0];

export const purgeExpired = async (db: Db): Promise<{ notebooks: string[]; pages: number }> => {
  const remove = (table: string) => db.query(`delete from ${table} where deleted_at < now() - make_interval(days => $1) returning id`, [RECOVERY_DAYS]);
  return { notebooks: (await remove("notebook")).rows.map((r) => r.id), pages: (await remove("page")).rowCount ?? 0 };
};
