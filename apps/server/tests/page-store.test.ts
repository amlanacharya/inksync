import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { createAuth, migrateAuth } from "../src/auth.ts";
import { connect, migrate } from "../src/database.ts";
import { createNotebook } from "../src/notebooks.ts";
import { appendUpdate, compactPage, loadPage } from "../src/page-store.ts";
import { ORIGIN, testDatabase } from "./harness.ts";

let database: Awaited<ReturnType<typeof testDatabase>>;
let db: pg.Pool;
beforeAll(async () => {
  database = await testDatabase();
  db = connect(database.url);
  await migrateAuth(createAuth(db, { publicUrl: ORIGIN, secret: "x".repeat(32), signUp: "open", port: 0, host: "", databaseUrl: "", trustProxy: false, webRoot: null, dataDir: "/nonexistent", snapshotSeconds: 0 }));
  await Promise.all([migrate(db), migrate(db)]);
  await db.query(`insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt") values ('u', 'U', 'u@example.org', false, now(), now())`);
});
afterAll(async () => { await db.end(); await database.drop(); });

const newPage = async () => (await createNotebook(db, "u", "N")).page.id;
const read = async (pageId: string) => {
  const doc = new Y.Doc();
  (await loadPage(db, pageId)).updates.forEach((u) => Y.applyUpdate(doc, u));
  return doc.getArray<string>("log").toArray();
};

describe("S1.4 page store", () => {
  it("loses nothing while writers and compaction run together", async () => {
    const pageId = await newPage();
    const write = async (name: string) => {
      const doc = new Y.Doc();
      for (let i = 0; i < 80; i++) {
        const before = Y.encodeStateVector(doc);
        doc.getArray("log").push([`${name}${i}`]);
        await appendUpdate(db, pageId, "u", Y.encodeStateAsUpdate(doc, before));
      }
    };
    let running = true;
    const compacting = (async () => { let n = 0; while (running) n += Number(await compactPage(db, pageId, 1)); return n; })();
    await Promise.all(["a", "b", "c", "d"].map(write));
    running = false;
    expect(await compacting).toBeGreaterThan(3);
    expect(new Set(await read(pageId)).size).toBe(320);
    await compactPage(db, pageId, 1);
    expect((await db.query("select count(*)::int as n from page_update where page_id = $1", [pageId])).rows[0].n).toBe(0);
    expect(await read(pageId)).toHaveLength(320);
  });

  it("refuses an update for a page that does not exist", async () => {
    await expect(appendUpdate(db, randomUUID(), "u", new Uint8Array([0, 0]))).rejects.toThrow();
  });
});
