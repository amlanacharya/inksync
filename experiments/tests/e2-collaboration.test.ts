import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { connect, DATABASE_URL, startServer, until } from "../src/collab-client.ts";
import { record } from "../src/record.ts";

const db = new pg.Pool({ connectionString: DATABASE_URL });
const report: Record<string, unknown> = {};
const cleanup: (() => unknown)[] = [];
let port = 42_100;

const server = async (mode: "stock" | "durable", at = ++port) => {
  const s = await startServer(mode, at);
  cleanup.push(s.kill);
  return { ...s, port: at };
};
const client = async (at: number, doc: string, token: string, state?: Y.Doc) => {
  const c = await connect(at, doc, token, state);
  cleanup.push(c.close);
  return c;
};
const stored = async (at: number, doc: string) => {
  const c = await client(at, doc, "ann99");
  await until(() => c.provider.isSynced, "initial sync");
  return c.list.toArray();
};

afterEach(async () => { for (const f of cleanup.splice(0).reverse()) await f(); });
afterAll(async () => { record("e2-collaboration", report); await db.end(); });

describe("E2 collaboration and durable acknowledgement", () => {
  it("shows that the stock store loses acknowledged edits when the server is killed", async () => {
    const doc = randomUUID();
    const s = await server("stock");
    const ann = await client(s.port, doc, "ann");
    await ann.acknowledged();
    ann.list.push(["acknowledged edit"]);
    await ann.acknowledged();
    await s.kill();
    ann.close();
    const after = await stored((await server("stock")).port, doc);
    report.stockStore = { acknowledged: 1, survivedKill: after.length };
    expect(after).toEqual([]);
  });

  it("keeps every acknowledged edit across 12 kills with two writers", async () => {
    const doc = randomUUID();
    const acknowledged: string[] = [];
    let sent = 0;
    for (let round = 0; round < 12; round++) {
      const s = await server("durable");
      const writers = await Promise.all(["ann", "bob"].map((t) => client(s.port, doc, t)));
      await Promise.all(writers.map((w) => w.acknowledged()));
      let running = true;
      const loops = writers.map(async (w, n) => {
        for (let i = 0; running; i++) {
          const id = `${round}-${n}-${i}`;
          w.list.push([id]);
          sent++;
          await w.acknowledged(1_000).then(() => running && acknowledged.push(id), () => {});
        }
      });
      await new Promise((r) => setTimeout(r, 60 + round * 25));
      running = false;
      await s.kill();
      writers.forEach((w) => w.close());
      await Promise.all(loops);
      if (round % 4 === 3) {
        const c = await server("durable");
        await c.call("compact", doc);
        await c.kill();
      }
    }
    const after = new Set(await stored((await server("durable")).port, doc));
    const lost = acknowledged.filter((id) => !after.has(id));
    report.durableLog = { kills: 12, sent, acknowledged: acknowledged.length, lost: lost.length };
    expect(acknowledged.length).toBeGreaterThan(100);
    expect(lost).toEqual([]);
  });

  it("does not acknowledge while the database refuses writes, and recovers without loss", async () => {
    const doc = randomUUID();
    const s = await server("durable");
    const ann = await client(s.port, doc, "ann");
    await ann.acknowledged();
    await s.call("breakDatabase");
    try {
      ann.list.push(["written during outage"]);
      await expect(ann.acknowledged(1_000)).rejects.toThrow("timed out");
    } finally {
      await s.call("repairDatabase");
    }
    await ann.acknowledged();
    await s.kill();
    ann.close();
    expect(await stored((await server("durable")).port, doc)).toEqual(["written during outage"]);
  });

  it("keeps server-side edits only when they are written to the log first", async () => {
    const doc = randomUUID();
    const s = await server("durable");
    const ann = await client(s.port, doc, "ann");
    await ann.acknowledged();
    await s.call("serverEdit", doc);
    await s.call("unloggedServerEdit", doc);
    await until(() => ann.list.length === 2, "both edits visible");
    ann.close();
    await s.kill();
    expect(await stored((await server("durable")).port, doc)).toEqual(["server edit"]);
  });

  it("merges edits made offline by two clients and ignores a replayed update", async () => {
    const doc = randomUUID();
    const s = await server("durable");
    const [ann, bob] = await Promise.all(["ann", "bob"].map((t) => client(s.port, doc, t)));
    await Promise.all([ann!.acknowledged(), bob!.acknowledged()]);
    await Promise.all([ann!.offline(), bob!.offline()]);
    ann!.document.getText("t").insert(0, "from ann ");
    bob!.document.getText("t").insert(0, "from bob ");
    await Promise.all([ann!.websocketProvider.connect(), bob!.websocketProvider.connect()]);
    const text = (c: typeof ann) => c!.document.getText("t").toString();
    await until(() => text(ann).length === 18 && text(ann) === text(bob), "convergence");
    const before = text(ann);
    Y.applyUpdate(bob!.document, Y.encodeStateAsUpdate(ann!.document));
    expect(text(bob)).toBe(before);
    expect(before).toContain("from ann ");
    expect(before).toContain("from bob ");
  });

  it("rejects viewer writes, keeps them out of the log, and cuts off a revoked editor", async () => {
    const doc = randomUUID();
    const s = await server("durable");
    const [ann, bob, vic] = await Promise.all(["ann", "bob", "vic"].map((t) => client(s.port, doc, t)));
    await Promise.all([ann!, bob!].map((c) => c.acknowledged()));
    await until(() => vic!.provider.isSynced, "viewer sync");
    vic!.list.push(["viewer write"]);
    ann!.list.push(["editor write"]);
    await until(() => vic!.list.toArray().includes("editor write"), "viewer sees editor write");
    expect(ann!.list.toArray()).toEqual(["editor write"]);
    const { rows } = await db.query("select distinct actor from doc_update where doc = $1", [doc]);
    expect(rows).toEqual([{ actor: "ann" }]);

    const start = performance.now();
    await s.call("revoke", "bob");
    await until(() => bob!.events.includes("denied"), "revoked editor denied on reconnect");
    report.revocation = { deniedAfterMs: Math.round(performance.now() - start) };
    bob!.list.push(["after revoke"]);
    await new Promise((r) => setTimeout(r, 300));
    expect(ann!.list.toArray()).not.toContain("after revoke");
  });

  it.each([2, 10])("measures remote update latency with %i concurrent editors", async (count) => {
    const doc = randomUUID();
    const s = await server("durable");
    const clients = await Promise.all(Array.from({ length: count }, (_, n) => client(s.port, doc, `ann${n}`)));
    await Promise.all(clients.map((c) => c.acknowledged()));
    const samples: number[] = [];
    const sentAt = new Map<string, number>();
    clients.forEach((c) => c.list.observe((e) => {
      if (e.transaction.local) return;
      for (const d of e.changes.delta) for (const id of (d.insert as string[]) ?? []) samples.push(performance.now() - sentAt.get(id)!);
    }));
    const edits = 60;
    await Promise.all(clients.map(async (c, n) => {
      for (let i = 0; i < edits; i++) {
        const id = `${n}-${i}`;
        sentAt.set(id, performance.now());
        c.list.push([id]);
        await new Promise((r) => setTimeout(r, 100));
      }
    }));
    await until(() => clients.every((c) => c.list.length === count * edits), "all edits everywhere");
    const sorted = samples.sort((a, b) => a - b);
    const at = (q: number) => Number(sorted[Math.floor(q * (sorted.length - 1))]!.toFixed(1));
    report[`latency${count}`] = { editors: count, samples: sorted.length, p50ms: at(0.5), p95ms: at(0.95), maxMs: at(1), network: "loopback, one container" };
    expect(at(0.95)).toBeLessThan(500);
  });
});
