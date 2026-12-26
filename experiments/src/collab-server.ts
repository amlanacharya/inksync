// Child process so that tests can kill it with SIGKILL.
// MODE=stock uses the documented debounced store. MODE=durable writes each update before the acknowledgement.
import { Server } from "@hocuspocus/server";
import pg from "pg";
import * as Y from "yjs";
import { appendOrdered, compact, isEmptyUpdate, load, migrate } from "./collab-store.ts";

const durable = process.env.MODE === "durable";
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
const roles: Record<string, "editor" | "viewer"> = { ann: "editor", bob: "editor", vic: "viewer" };
const revoked = new Set<string>();
const SYNC_STEP_2 = 1;
const UPDATE = 2;

// Hocuspocus reports every setup failure as an authentication failure. The reason tells the client which one it was.
const failure = (reason: string) => Object.assign(new Error(reason), { reason });

await migrate(db);

const server = new Server({
  port: Number(process.env.PORT), quiet: true, stopOnSignals: false,
  async onAuthenticate({ token, connectionConfig }) {
    const user = token.replace(/\d+$/, "");
    if (!roles[user] || revoked.has(token)) throw failure("permission_denied");
    connectionConfig.readOnly = roles[user] === "viewer";
    return { user: token };
  },
  async onLoadDocument({ documentName, document }) {
    const { state } = await load(db, documentName).catch(() => { throw failure("storage_unavailable"); });
    if (state) Y.applyUpdate(document, state);
  },
  async beforeSync({ connection, documentName, type, payload, context }) {
    if (!durable || connection.readOnly || (type !== SYNC_STEP_2 && type !== UPDATE) || isEmptyUpdate(payload)) return;
    await appendOrdered(db, documentName, context.user, payload);
  },
  async onStoreDocument({ documentName, document }) {
    if (durable) return;
    await db.query(
      `insert into doc_snapshot (doc, seq, state) values ($1, 0, $2)
       on conflict (doc) do update set state = excluded.state`, [documentName, Buffer.from(Y.encodeStateAsUpdate(document))]);
  },
});

const commands: Record<string, (arg: string) => Promise<unknown>> = {
  compact: (doc) => compact(db, doc),
  revoke: async (token) => {
    revoked.add(token);
    for (const doc of server.hocuspocus.documents.values())
      for (const connection of doc.getConnections())
        if (connection.context.user === token) connection.close({ code: 4403, reason: "permission_revoked" });
  },
  // Import, restore and Git reconciliation do not pass through beforeSync, so they must write to the log themselves.
  serverEdit: async (doc) => {
    const connection = await server.hocuspocus.openDirectConnection(doc, { user: "system" });
    try {
      const live = connection.document!;
      const draft = new Y.Doc();
      Y.applyUpdate(draft, Y.encodeStateAsUpdate(live));
      draft.getArray("log").push(["server edit"]);
      const update = Y.encodeStateAsUpdate(draft, Y.encodeStateVector(live));
      await appendOrdered(db, doc, "system", update);
      Y.applyUpdate(live, update, { source: "local" });
    } finally {
      await connection.disconnect();
    }
  },
  unloggedServerEdit: async (doc) => {
    const connection = await server.hocuspocus.openDirectConnection(doc, { user: "system" });
    await connection.transact((d) => { d.getArray("log").push(["unlogged server edit"]); });
    await connection.disconnect();
  },
  breakDatabase: () => db.query("alter table doc_update rename to doc_update_gone"),
  repairDatabase: () => db.query("alter table doc_update_gone rename to doc_update"),
};

process.on("message", async ({ id, name, arg }: { id: number; name: string; arg: string }) => {
  const result = await commands[name]!(arg).then((value) => ({ value }), (error) => ({ error: String(error) }));
  process.send!({ id, ...result });
});

await server.listen();
process.send!({ ready: true });
