import { fork, type ChildProcess } from "node:child_process";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import * as Y from "yjs";

export const DATABASE_URL = process.env.DATABASE_URL ?? "postgres://postgres@localhost:5433/inksync_spike";

export const until = async (check: () => boolean, what: string, ms = 10_000) => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 2));
  }
};

export const startServer = async (mode: "stock" | "durable", port: number) => {
  const child: ChildProcess = fork(new URL("./collab-server.ts", import.meta.url).pathname, {
    env: { ...process.env, MODE: mode, PORT: String(port), DATABASE_URL }, execArgv: ["--import", "tsx"],
    stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
  await new Promise<void>((resolve, reject) => {
    child.once("message", () => resolve());
    child.once("exit", (code) => reject(new Error(`server exited with ${code}`)));
  });
  let next = 0;
  const call = (name: string, arg = "") => new Promise<unknown>((resolve, reject) => {
    const id = next++;
    const listen = (m: { id?: number; value?: unknown; error?: string }) => {
      if (m.id !== id) return;
      child.off("message", listen);
      m.error ? reject(new Error(m.error)) : resolve(m.value);
    };
    child.on("message", listen);
    child.send({ id, name, arg });
  });
  const kill = () => new Promise<void>((resolve) => {
    if (child.exitCode !== null || child.signalCode) return resolve();
    child.once("exit", () => resolve());
    child.kill("SIGKILL");
  });
  return { call, kill };
};

export const connect = async (port: number, name: string, token: string, document = new Y.Doc()) => {
  const events: string[] = [];
  const websocketProvider = new HocuspocusProviderWebsocket({ url: `ws://127.0.0.1:${port}`, delay: 50, minDelay: 50 });
  const provider = new HocuspocusProvider({
    websocketProvider, name, token, document,
    onAuthenticationFailed: ({ reason }) => {
      if (reason === "permission_denied") events.push("denied");
      else reattach();
    },
    onClose: ({ event }) => events.push(`close:${event.code}`),
  });
  provider.attach();
  // The provider does not retry when the server closes one document on a live socket, so the app must.
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  provider.on("synced", () => { attempt = 0; });
  const reattach = () => {
    if (websocketProvider.status !== "connected" || events.includes("denied")) return;
    clearTimeout(timer);
    timer = setTimeout(() => { provider.detach(); provider.attach(); }, Math.min(50 * 2 ** attempt++, 2_000));
  };
  provider.on("close", reattach);
  const acknowledged = (ms?: number) => until(() => provider.isSynced && !provider.hasUnsyncedChanges, "acknowledgement", ms);
  const offline = async () => {
    websocketProvider.disconnect();
    await until(() => websocketProvider.status === "disconnected", "disconnect");
  };
  const close = () => { clearTimeout(timer); provider.destroy(); websocketProvider.destroy(); };
  return { document, provider, websocketProvider, events, acknowledged, offline, close, list: document.getArray<string>("log") };
};
