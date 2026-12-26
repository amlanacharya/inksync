import type { IncomingMessage, Server } from "node:http";
import { Hocuspocus, type WebSocketLike } from "@hocuspocus/server";
import { EDITOR_SCHEMA, type LiveReason } from "@inksync/shared";
import type { FastifyBaseLogger } from "fastify";
import { WebSocketServer } from "ws";
import * as Y from "yjs";
import type { Auth } from "./auth.ts";
import type { Db } from "./database.ts";
import { canEditPage } from "./notebooks.ts";
import { appendUpdate, compactPage, isEmptyUpdate, loadPage } from "./page-store.ts";

type Context = { userId: string; headers: Headers };

const SYNC_STEP_2 = 1;
const UPDATE = 2;
const RECHECK_MS = 60_000;

// Hocuspocus reports every setup failure as an authentication failure. The reason tells the client which one it was.
const refuse = (reason: LiveReason) => Object.assign(new Error(reason), { reason });
const isUuid = (value: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);

export const createLive = (db: Db, auth: Auth, origin: string, log: FastifyBaseLogger) => {
  const userOf = async (headers: Headers) => (await auth.api.getSession({ headers }))?.user.id ?? null;
  const storage = <T>(work: Promise<T>) => work.catch((error: Error) => {
    log.error({ code: (error as { code?: string }).code }, "live storage failed");
    throw refuse("storage_unavailable");
  });

  const live = new Hocuspocus<Context>({
    quiet: true,
    async onAuthenticate({ documentName, token, requestHeaders }) {
      if (Number(token) !== EDITOR_SCHEMA) throw refuse("client_outdated");
      const userId = await storage(userOf(requestHeaders));
      if (!userId || !isUuid(documentName) || !(await storage(canEditPage(db, userId, documentName)))) throw refuse("permission_denied");
      return { userId, headers: requestHeaders };
    },
    async onLoadDocument({ documentName, document }) {
      const { updates } = await storage(loadPage(db, documentName));
      updates.forEach((u) => Y.applyUpdate(document, u));
    },
    // Hocuspocus waits for this hook before it applies and acknowledges an update. When it throws, the connection
    // closes without an acknowledgement and the client sends the edit again.
    async beforeSync({ connection, documentName, type, payload, context }) {
      if (connection.readOnly || (type !== SYNC_STEP_2 && type !== UPDATE) || isEmptyUpdate(payload)) return;
      await storage(appendUpdate(db, documentName, context.userId, payload));
    },
    async onStoreDocument({ documentName }) {
      await compactPage(db, documentName).catch((error: Error) => log.error({ page: documentName, code: (error as { code?: string }).code }, "compaction failed"));
    },
  });

  const closePage = (pageId: string, reason: LiveReason = "page_closed") =>
    live.documents.get(pageId)?.getConnections().forEach((c) => c.close({ code: 4403, reason }));

  // Ends connections whose session has expired or whose access was removed.
  const recheck = async () => {
    for (const [pageId, document] of live.documents)
      for (const connection of document.getConnections()) {
        const { headers } = connection.context as Context;
        const userId = await userOf(headers);
        if (!userId || !(await canEditPage(db, userId, pageId))) connection.close({ code: 4403, reason: "permission_denied" });
      }
  };
  const timer = setInterval(() => recheck().catch(() => log.error("access recheck failed")), RECHECK_MS);

  const sockets = new WebSocketServer({ noServer: true, maxPayload: 5_000_000 });
  const attach = (server: Server) =>
    server.on("upgrade", (request: IncomingMessage, socket, head) => {
      if (request.url !== "/live" || request.headers.origin !== origin) {
        socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
        return;
      }
      sockets.handleUpgrade(request, socket, head, (ws) => {
        const headers = new Headers({ cookie: request.headers.cookie ?? "" });
        const client = live.handleConnection(ws as unknown as WebSocketLike, new Request(`${origin}/live`, { headers }));
        ws.on("message", (data: Buffer) => client.handleMessage(new Uint8Array(data)));
        ws.on("pong", () => client.touch());
        ws.on("close", (code, reason) => client.handleClose({ code, reason: reason.toString() }));
        ws.on("error", () => ws.terminate());
      });
    });

  const stop = async () => {
    clearInterval(timer);
    live.closeConnections();
    sockets.clients.forEach((s) => s.terminate());
    sockets.close();
  };
  return { attach, closePage, recheck, stop };
};
