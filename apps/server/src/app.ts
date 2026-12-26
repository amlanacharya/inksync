import fastifyStatic from "@fastify/static";
import { Change, Create, type ErrorCode } from "@inksync/shared";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fromNodeHeaders } from "better-auth/node";
import fastify, { LogController, type FastifyRequest } from "fastify";
import { z } from "zod";
import { CLIENT_IP, createAuth, migrateAuth } from "./auth.ts";
import type { Config } from "./config.ts";
import { connect, migrate } from "./database.ts";
import { createLive } from "./live.ts";
import { historyOf, removeRepository, snapshotChanged } from "./history.ts";
import * as notebooks from "./notebooks.ts";
import { search } from "./search.ts";
import { BadUpload, exportZip, importUpload } from "./transfer.ts";

const POLICY = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self'",
  "connect-src 'self'", "manifest-src 'self'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join("; ");
const STATUS: Record<ErrorCode, number> = { not_found: 404, not_signed_in: 401, invalid_request: 400, forbidden_origin: 403, internal: 500, invalid_upload: 400 };
const fail = (code: ErrorCode) => Object.assign(new Error(code), { appCode: code });

const DAY = 24 * 60 * 60 * 1000;

export const createApp = async (config: Config, { logger = true }: { logger?: boolean } = {}) => {
  const db = connect(config.databaseUrl);
  const auth = createAuth(db, config);
  await migrateAuth(auth);
  await migrate(db);

  // Request logs hold the route and status only, never titles, note text or addresses with ids of people.
  const app = fastify({ logger, trustProxy: config.trustProxy, logController: new LogController({ disableRequestLogging: true }), bodyLimit: 1_000_000 });
  const live = createLive(db, auth, config.publicUrl, app.log);
  live.attach(app.server);

  app.addHook("onRequest", async (request, reply) => {
    reply.headers({
      "content-security-policy": POLICY, "x-content-type-options": "nosniff", "referrer-policy": "no-referrer",
      "permissions-policy": "camera=(), geolocation=(), microphone=(self)",
    });
    if (request.url.startsWith("/api/")) reply.header("cache-control", "no-store");
    if (!["GET", "HEAD"].includes(request.method) && request.headers.origin !== config.publicUrl) throw fail("forbidden_origin");
  });
  app.addHook("onResponse", async (request, reply) => {
    request.log.info({ method: request.method, route: request.routeOptions.url, status: reply.statusCode, ms: Math.round(reply.elapsedTime) }, "request");
  });
  app.setErrorHandler((error: Error & { appCode?: ErrorCode; statusCode?: number }, request, reply) => {
    const code: ErrorCode = error.appCode ?? (error instanceof z.ZodError || (error.statusCode ?? 500) < 500 ? "invalid_request" : "internal");
    if (code === "internal") request.log.error({ name: error.name, code: (error as { code?: string }).code, stack: error.stack?.split("\n").slice(1, 4) }, "request failed");
    return reply.status(STATUS[code]).send({ error: code });
  });

  app.route({
    method: ["GET", "POST"], url: "/api/auth/*",
    handler: async (request, reply) => {
      const headers = fromNodeHeaders(request.headers);
      headers.delete("content-length");
      headers.set(CLIENT_IP, request.ip);
      const response = await auth.handler(new Request(new URL(request.url, config.publicUrl), {
        method: request.method, headers, ...(request.body ? { body: JSON.stringify(request.body) } : {}),
      }));
      reply.status(response.status);
      response.headers.forEach((value, key) => { if (key !== "set-cookie") reply.header(key, value); });
      const cookies = response.headers.getSetCookie();
      if (cookies.length) reply.header("set-cookie", cookies);
      return reply.send(response.body ? await response.text() : null);
    },
  });

  const user = async (request: FastifyRequest) => {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
    if (!session) throw fail("not_signed_in");
    return session.user.id;
  };
  const id = (request: FastifyRequest) => {
    const parsed = z.object({ id: z.uuid() }).safeParse(request.params);
    if (!parsed.success) throw fail("not_found");
    return parsed.data.id;
  };
  const allowedNotebook = async (request: FastifyRequest, notebookId: string | null) => {
    if (!notebookId || !(await notebooks.roleInNotebook(db, await user(request), notebookId))) throw fail("not_found");
    return notebookId;
  };
  const allowedPage = async (request: FastifyRequest) => {
    await user(request);
    await allowedNotebook(request, await notebooks.notebookOfPage(db, id(request)));
    return id(request);
  };

  app.get("/api/health", async () => { await db.query("select 1"); return { ok: true }; });
  app.get("/api/notebooks", async (request) => notebooks.listNotebooks(db, await user(request)));
  app.post("/api/notebooks", async (request, reply) => {
    const owner = await user(request);
    return reply.status(201).send(await notebooks.createNotebook(db, owner, Create.parse(request.body).title));
  });
  app.get("/api/notebooks/:id", async (request) => { await user(request); return notebooks.readNotebook(db, await allowedNotebook(request, id(request))); });
  app.patch("/api/notebooks/:id", async (request) => {
    await user(request);
    const notebookId = await allowedNotebook(request, id(request));
    const change = Change.parse(request.body);
    const result = await notebooks.change(db, "notebook", notebookId, change);
    if (change.deleted) (await notebooks.readNotebook(db, notebookId)).pages.forEach((p) => live.closePage(p.id));
    return result;
  });
  app.post("/api/notebooks/:id/pages", async (request, reply) => {
    await user(request);
    const notebookId = await allowedNotebook(request, id(request));
    return reply.status(201).send(await notebooks.createPage(db, notebookId, Create.parse(request.body).title));
  });
  app.patch("/api/pages/:id", async (request) => {
    const pageId = await allowedPage(request);
    const change = Change.parse(request.body);
    const result = await notebooks.change(db, "page", pageId, change);
    if (change.deleted) live.closePage(pageId);
    return result;
  });

  app.get("/api/notebooks/:id/export", async (request, reply) => {
    await user(request);
    const notebookId = await allowedNotebook(request, id(request));
    const zip = await exportZip(db, notebookId);
    return reply.header("content-type", "application/zip").header("content-disposition", 'attachment; filename="notebook.zip"').send(Buffer.from(zip));
  });
  app.get("/api/notebooks/:id/history", async (request) => { await user(request); return historyOf(db, await allowedNotebook(request, id(request))); });
  app.get("/api/notebooks/:id/files/*", async (request, reply) => {
    await user(request);
    const notebookId = await allowedNotebook(request, id(request));
    const path = (request.params as Record<string, string>)["*"];
    const row = (await db.query("select bytes from asset where notebook_id = $1 and path = $2", [notebookId, path])).rows[0];
    if (!row) throw fail("not_found");
    const type = /\.(png|jpe?g|gif|webp|svg)$/i.exec(path!)?.[1]?.toLowerCase();
    // A file opened directly gets no script, network or same origin access.
    return reply.header("content-security-policy", "sandbox; default-src 'none'; style-src 'unsafe-inline'")
      .header("content-type", type ? `image/${type === "svg" ? "svg+xml" : type === "jpg" ? "jpeg" : type}` : "text/plain; charset=utf-8").send(row.bytes);
  });
  // A person's own handwriting font stays with the install's data, never in the source tree.
  app.get("/api/fonts/my-hand", async (request, reply) => {
    await user(request);
    const font = await readFile(join(config.dataDir, "fonts/my-hand.woff2")).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    return font ? reply.header("content-type", "font/woff2").send(font) : reply.status(204).send();
  });
  app.get("/api/search", async (request) => {
    const userId = await user(request);
    return search(db, userId, z.object({ q: z.string().trim().min(1).max(200) }).parse(request.query).q);
  });
  app.addContentTypeParser("application/octet-stream", { parseAs: "buffer" }, (_request, body, done) => done(null, body));
  app.post("/api/import", { bodyLimit: 30_000_000 }, async (request, reply) => {
    const userId = await user(request);
    const { name } = z.object({ name: z.string().min(1).max(200) }).parse(request.query);
    if (!Buffer.isBuffer(request.body)) throw fail("invalid_request");
    const result = await importUpload(db, userId, new Uint8Array(request.body), name).catch((error: unknown) => {
      throw error instanceof BadUpload ? fail("invalid_upload") : error;
    });
    return reply.status(201).send(result);
  });

  if (config.webRoot) {
    await app.register(fastifyStatic, { root: config.webRoot, setHeaders: (reply, path) => { reply.header("cache-control", path.includes("/assets/") ? "public, max-age=31536000, immutable" : "no-cache"); } });
    app.setNotFoundHandler((request, reply) =>
      request.method === "GET" && !request.url.startsWith("/api/") && request.headers.accept?.includes("text/html")
        ? reply.sendFile("index.html") : reply.status(404).send({ error: "not_found" }));
  }

  const purge = () => notebooks.purgeExpired(db).then(async (removed) => {
    for (const notebookId of removed.notebooks) await removeRepository(config.dataDir, notebookId);
    app.log.info({ notebooks: removed.notebooks.length, pages: removed.pages }, "purged expired items");
  }).catch(() => app.log.error("purge failed"));
  const timer = setInterval(purge, DAY);

  // One round at a time. A round that is still running when the next is due is not repeated.
  let round: Promise<void> | null = null;
  const commit = () => (round ??= snapshotChanged(db, config.dataDir, (notebook, error) => app.log.error({ notebook, name: error.name }, "snapshot failed"))
    .catch(() => { app.log.error("snapshot round failed"); }).finally(() => { round = null; }));
  const worker = config.snapshotSeconds > 0 ? setInterval(commit, config.snapshotSeconds * 1000) : undefined;
  app.addHook("onReady", async () => { void purge(); });
  app.addHook("preClose", live.stop);
  app.addHook("onClose", async () => { clearInterval(timer); clearInterval(worker); await round; await db.end(); });
  return { app, db, live, commit };
};
