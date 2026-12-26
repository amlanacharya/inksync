import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { EDITOR_SCHEMA, type LiveReason } from "@inksync/shared";
import { useEffect, useState } from "react";
import * as Y from "yjs";

export type SaveState = "opening" | "saved" | "saving" | "reconnecting" | "unsaved" | "closed" | "denied" | "outdated";
export type LivePage = { document: Y.Doc; state: SaveState; ready: boolean };

const FINAL: Partial<Record<LiveReason, SaveState>> = { page_closed: "closed", permission_denied: "denied", client_outdated: "outdated" };

// "Saved" is shown only when the server has confirmed every edit, and it confirms after its database has.
export const openPage = (pageId: string, onChange: (page: LivePage) => void) => {
  const document = new Y.Doc();
  let ready = false;
  let dirty = false;
  let ended: SaveState | null = null;
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  // The provider gives up silently if delay is below minDelay, which is 1000 unless set.
  const websocketProvider = new HocuspocusProviderWebsocket({ url: `${location.origin.replace(/^http/, "ws")}/live`, delay: 500, minDelay: 500, maxDelay: 10_000 });
  const online = () => websocketProvider.status === "connected";
  const report = () => {
    const settled = provider.isSynced && !provider.hasUnsyncedChanges;
    if (settled) { ready = true; dirty = false; attempt = 0; }
    const state = ended ?? (settled ? "saved" : !ready ? (online() ? "opening" : "reconnecting") : dirty ? (online() ? "saving" : "unsaved") : online() ? "saved" : "reconnecting");
    onChange({ document, state, ready });
  };
  // The provider does not retry when the server closes one document on a working socket.
  const again = () => {
    if (ended || !online()) return;
    clearTimeout(timer);
    timer = setTimeout(() => { provider.detach(); provider.attach(); }, Math.min(500 * 2 ** attempt++, 10_000));
  };
  const stopped = (reason: string) => {
    ended = FINAL[reason as LiveReason] ?? null;
    if (ended) websocketProvider.disconnect();
    else again();
    report();
  };

  const provider: HocuspocusProvider = new HocuspocusProvider({
    websocketProvider, name: pageId, document, token: String(EDITOR_SCHEMA),
    onAuthenticationFailed: ({ reason }) => stopped(reason), onClose: ({ event }) => { if (!ended) stopped(event.reason); },
    onSynced: () => report(), onStatus: () => report(), onUnsyncedChanges: () => queueMicrotask(report),
  });
  document.on("update", (_update: Uint8Array, origin: unknown) => { if (origin !== provider) { dirty = true; report(); } });
  provider.attach();

  const warn = (event: BeforeUnloadEvent) => { if (dirty) event.preventDefault(); };
  window.addEventListener("beforeunload", warn);
  return {
    hasUnsaved: () => dirty,
    close: () => {
      window.removeEventListener("beforeunload", warn);
      clearTimeout(timer);
      onChange = () => {};
      provider.destroy();
      websocketProvider.destroy();
      document.destroy();
    },
  };
};

// Leaving a page while edits are unconfirmed keeps its connection open until they are saved.
const closeWhenSaved = (page: ReturnType<typeof openPage>) => {
  if (!page.hasUnsaved()) return page.close();
  const timer = setInterval(() => { if (!page.hasUnsaved()) { clearInterval(timer); page.close(); } }, 200);
};

export const useLivePage = (pageId: string) => {
  const [page, setPage] = useState<LivePage | null>(null);
  useEffect(() => {
    let mounted = true;
    const opened = openPage(pageId, (next) => { if (mounted) setPage(next); });
    return () => { mounted = false; setPage(null); closeWhenSaved(opened); };
  }, [pageId]);
  return page;
};
