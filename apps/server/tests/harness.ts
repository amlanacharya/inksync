import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { EDITOR_SCHEMA } from "@inksync/shared";
import pg from "pg";
import { WebSocket } from "ws";
import * as Y from "yjs";
import { createApp } from "../src/app.ts";
import type { Config } from "../src/config.ts";

const ADMIN = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5433/postgres";
export const ORIGIN = "http://inksync.test";

// Each test file gets its own database on a real PostgreSQL server.
export const testDatabase = async () => {
  const name = `inksync_test_${randomUUID().replaceAll("-", "")}`;
  const admin = new pg.Client(ADMIN);
  await admin.connect();
  await admin.query(`create database ${name}`);
  const url = new URL(ADMIN);
  url.pathname = `/${name}`;
  return { url: url.href, drop: async () => { await admin.query(`drop database ${name} with (force)`); await admin.end(); } };
};

export const startApp = async (databaseUrl: string, overrides: Partial<Config> = {}) => {
  const running = await createApp({
    port: 0, host: "127.0.0.1", databaseUrl, publicUrl: ORIGIN, secret: "test-secret-that-is-long-enough-000", signUp: "open",
    trustProxy: true, webRoot: null, dataDir: join(tmpdir(), `inksync-test-${randomUUID()}`), snapshotSeconds: 0, ...overrides,
  }, { logger: false });
  await running.app.listen({ port: 0, host: "127.0.0.1" });
  return { ...running, port: (running.app.server.address() as AddressInfo).port };
};
export type Running = Awaited<ReturnType<typeof startApp>>;

let address = 1;
export const person = (server: Running) => {
  let cookie = "";
  const ip = `10.0.0.${address++}`;
  const raw = (url: string) => server.app.inject({ method: "GET", url, headers: { origin: ORIGIN, cookie, "x-forwarded-for": ip } });
  const call = async (method: "GET" | "POST" | "PATCH", url: string, body?: unknown, headers: Record<string, string> = {}) => {
    const response = await server.app.inject({ method, url, headers: { origin: ORIGIN, cookie, "x-forwarded-for": ip, ...headers }, ...(body === undefined ? {} : { payload: body as object }) });
    const set = [response.headers["set-cookie"] ?? []].flat();
    if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
    return { status: response.statusCode, body: response.body ? JSON.parse(response.body) : null, headers: response.headers };
  };
  const signUp = (email = `${randomUUID()}@example.org`, password = "correct horse battery") =>
    call("POST", "/api/auth/sign-up/email", { name: "Test", email, password });
  const open = (pageId: string, { token = String(EDITOR_SCHEMA), origin = ORIGIN } = {}) => {
    const events: string[] = [];
    const headers = { origin, cookie };
    class Socket extends WebSocket { constructor(url: string) { super(url, { headers }); } }
    const websocketProvider = new HocuspocusProviderWebsocket({ url: `ws://127.0.0.1:${server.port}/live`, WebSocketPolyfill: Socket as never, maxAttempts: 1 });
    const document = new Y.Doc();
    const provider = new HocuspocusProvider({
      websocketProvider, name: pageId, token, document,
      onAuthenticationFailed: ({ reason }) => { events.push(reason); }, onClose: ({ event }) => { events.push(event.reason || `closed:${event.code}`); },
    });
    provider.attach();
    return { provider, document, events, close: () => { provider.destroy(); websocketProvider.destroy(); } };
  };
  return { call, raw, signUp, open };
};

export const until = async (check: () => boolean, what: string, ms = 5_000) => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 5));
  }
};
