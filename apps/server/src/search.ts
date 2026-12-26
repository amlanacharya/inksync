import { readDoc, type JsonNode, type VisualData } from "@inksync/content";
import type { SearchResult } from "@inksync/shared";
import type { Db } from "./database.ts";
import { openDoc } from "./page-store.ts";

const BLOCKS = new Set(["paragraph", "heading", "codeBlock", "raw"]);
const textOf = (node: JsonNode): string =>
  (node.text ?? (node.type === "inlineMath" ? String(node.attrs?.latex) : "")) + (node.content?.map(textOf).join("") ?? "") + (BLOCKS.has(node.type ?? "") ? "\n" : "");
const visualText = (v: VisualData) => [v.caption, v.description, v.payload.transcription, v.payload.source, v.payload.latex].filter((s) => typeof s === "string" && s).join("\n");

const latest = `coalesce(greatest((select max(seq) from page_update u where u.page_id = page.id), (select seq from page_snapshot s where s.page_id = page.id)), 0)`;

// The index is brought up to date before it is searched, so a word typed a moment ago is found. It can be dropped and rebuilt.
const refresh = async (db: Db, userId: string) => {
  const { rows } = await db.query(
    `select page.id, ${latest} as seq from page join notebook on notebook.id = page.notebook_id left join page_text t on t.page_id = page.id
     where notebook.owner_id = $1 and notebook.deleted_at is null and page.deleted_at is null and t.seq is distinct from ${latest}`, [userId]);
  for (const { id, seq } of rows) {
    const { nodes, visuals } = readDoc(await openDoc(db, id));
    const body = [...nodes.map(textOf), ...Object.values(visuals).map(visualText)].join("\n");
    await db.query("insert into page_text (page_id, seq, body) values ($1, $2, $3) on conflict (page_id) do update set seq = excluded.seq, body = excluded.body", [id, seq, body]);
  }
};

export const search = async (db: Db, userId: string, query: string): Promise<SearchResult[]> => {
  await refresh(db, userId);
  const pattern = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
  const { rows } = await db.query(
    `select notebook.id as "notebookId", notebook.title as "notebookTitle", page.id as "pageId", page.title as "pageTitle", t.body
     from page join notebook on notebook.id = page.notebook_id join page_text t on t.page_id = page.id
     where notebook.owner_id = $1 and notebook.deleted_at is null and page.deleted_at is null
       and (page.title ilike $2 or notebook.title ilike $2 or t.body ilike $2)
     order by (page.title ilike $2) desc, notebook.created_at desc, page.position limit 50`, [userId, pattern]);
  return rows.map(({ body, ...row }: SearchResult & { body: string }) => {
    const at = Math.max(body.toLowerCase().indexOf(query.toLowerCase()), 0);
    return { ...row, snippet: body.slice(Math.max(at - 40, 0), at + query.length + 80).replace(/\s+/g, " ").trim() };
  });
};
