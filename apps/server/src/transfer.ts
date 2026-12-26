import { ASSET_PATH, exportNotebook, importNotebook, readDoc, writeDoc, type Files, type NotebookContent } from "@inksync/content";
import { sanitiseSvg } from "@inksync/content/svg";
import { unzipSync, zipSync } from "fflate";
import { JSDOM } from "jsdom";
import * as Y from "yjs";
import { transaction, type Db, type Tx } from "./database.ts";
import { openDoc } from "./page-store.ts";

const LIMIT = { files: 2_000, bytes: 100_000_000 };
let view: (Window & typeof globalThis) | undefined;
const clean = (svg: string) => {
  view ??= new JSDOM("").window as unknown as Window & typeof globalThis;
  const result = sanitiseSvg(svg, view);
  return result.ok ? result.svg : null;
};

// Everything in the notebook as it stands in the database. Deleted pages are left out, archived ones are kept.
export const collect = async (db: Db | Tx, notebookId: string): Promise<NotebookContent> => {
  const notebook = (await db.query("select title from notebook where id = $1", [notebookId])).rows[0];
  const rows = (await db.query("select id, title from page where notebook_id = $1 and deleted_at is null order by position", [notebookId])).rows;
  const pages = [];
  for (const { id, title } of rows) {
    const content = readDoc(await openDoc(db, id));
    for (const v of Object.values(content.visuals)) if (v.svg) v.svg = clean(v.svg) ?? undefined;
    pages.push({ id, title, content });
  }
  const assets = (await db.query("select path, bytes from asset where notebook_id = $1 order by path", [notebookId])).rows;
  return { id: notebookId, title: notebook.title, pages, assets: assets.map((a) => ({ path: a.path, bytes: new Uint8Array(a.bytes) })) };
};

export const exportZip = async (db: Db, notebookId: string): Promise<Uint8Array> => {
  const { files, warnings } = exportNotebook(await collect(db, notebookId));
  if (warnings.length) files["WARNINGS.txt"] = new TextEncoder().encode(warnings.join("\n") + "\n");
  // A fixed time keeps two exports of the same content identical.
  return zipSync(files, { mtime: new Date("1980-01-01T12:00:00Z") });
};

export class BadUpload extends Error {}

export const readUpload = (bytes: Uint8Array, name: string): Files => {
  if (!/\.zip$/i.test(name)) {
    if (!/\.(md|markdown)$/i.test(name)) throw new BadUpload("type");
    return { [name.replace(/[\\/]/g, "_")]: bytes };
  }
  let total = 0;
  let count = 0;
  try {
    // Sizes are checked from the archive's index before anything is unpacked. No path is ever used on disk.
    return unzipSync(bytes, { filter: (file) => {
      if (file.name.endsWith("/") || file.name.startsWith("__MACOSX/")) return false;
      if (++count > LIMIT.files || (total += file.originalSize) > LIMIT.bytes) throw new BadUpload("size");
      return true;
    } });
  } catch (error) {
    throw error instanceof BadUpload ? error : new BadUpload("zip");
  }
};

export const importUpload = async (db: Db, userId: string, bytes: Uint8Array, name: string) => {
  const files = readUpload(bytes, name);
  let notebook: ReturnType<typeof importNotebook>;
  try { notebook = importNotebook(files, name.replace(/\.[^.]+$/, "").slice(0, 200) || "Imported"); }
  catch { throw new BadUpload("content"); }
  if (!notebook.pages.length) throw new BadUpload("empty");
  const warnings = [...notebook.warnings];
  for (const page of notebook.pages)
    for (const v of Object.values(page.content.visuals)) {
      if (!v.svg) continue;
      const safe = clean(v.svg);
      if (safe === null) warnings.push(`A picture in ${page.title} could not be read and was left out.`);
      v.svg = safe ?? undefined;
    }
  return transaction(db, async (tx) => {
    const id: string = (await tx.query("insert into notebook (owner_id, title) values ($1, $2) returning id", [userId, notebook.title])).rows[0].id;
    let position = 0;
    let first = "";
    for (const page of notebook.pages) {
      const pageId: string = (await tx.query("insert into page (notebook_id, title, position) values ($1, $2, $3) returning id", [id, page.title, ++position])).rows[0].id;
      first ||= pageId;
      await tx.query("insert into page_update (page_id, actor_id, payload) values ($1, $2, $3)", [pageId, userId, Buffer.from(Y.encodeStateAsUpdate(writeDoc(page.content)))]);
    }
    for (const asset of notebook.assets.filter((a) => ASSET_PATH.test(a.path)))
      await tx.query("insert into asset (notebook_id, path, bytes) values ($1, $2, $3)", [id, asset.path, Buffer.from(asset.bytes)]);
    return { notebookId: id, pageId: first, warnings };
  });
};
