import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const announce = () => listeners.forEach((f) => f());
window.addEventListener("popstate", announce);

export const go = (path: string, { replace = false } = {}) => {
  history[replace ? "replaceState" : "pushState"](null, "", path);
  announce();
};

export const useRoute = () => {
  const path = useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => location.pathname);
  const [, notebookId, pageId] = /^\/n\/([^/]+)(?:\/p\/([^/]+))?$/.exec(path) ?? [];
  return { notebookId, pageId };
};
