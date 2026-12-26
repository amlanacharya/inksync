import "./asset-path.ts";
import { Excalidraw, exportToSvg, restoreElements } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import { useEffect, useRef } from "react";

type Element = Record<string, unknown> & { id: string; version: number; isDeleted?: boolean };
type Api = Parameters<NonNullable<Parameters<typeof Excalidraw>[0]["excalidrawAPI"]>>[0];

// Every property in a fixed order, so that two copies of an element compare equal only when nothing differs.
const stable = (element: Element) => JSON.stringify(element, Object.keys(element).sort());
const summary = (elements: readonly Element[]) => elements.map((e) => `${e.id}:${e.version}:${e.versionNonce}`).join();

// Takes from the shared copy only what is new or newer. An older copy of this canvas's own drawing never replaces it.
export const incoming = (local: readonly Element[], shared: readonly Element[]) => {
  const byId = new Map(local.map((e) => [e.id, e]));
  const newer = shared.filter((e) => {
    const mine = byId.get(e.id);
    return !mine || e.version > mine.version || (e.version === mine.version && stable(e) !== stable(mine));
  });
  newer.forEach((e) => byId.set(e.id, e));
  return newer.length ? [...byId.values()].sort((a, b) => (String(a.index) < String(b.index) ? -1 : String(a.index) > String(b.index) ? 1 : 0)) : null;
};

export const drawingSvg = async (elements: unknown[]) => {
  const visible = (elements as Element[]).filter((e) => !e.isDeleted);
  if (!visible.length) return "";
  const svg = await exportToSvg({ elements: visible as never, appState: { exportBackground: true, viewBackgroundColor: "#ffffff" }, files: null });
  return new XMLSerializer().serializeToString(svg);
};

export default function Sketch({ elements, readOnly, onChange }: { elements: unknown[]; readOnly: boolean; onChange: (elements: unknown[]) => void }) {
  const api = useRef<Api | null>(null);
  const known = useRef(summary(elements as Element[]));
  const scene = () => api.current?.getSceneElementsIncludingDeleted() as unknown as Element[] | undefined;
  // Changes from elsewhere are put on the canvas.
  useEffect(() => {
    const local = scene();
    const merged = local && incoming(local, elements as Element[]);
    if (!merged) return;
    api.current!.updateScene({ elements: restoreElements(merged as never, null) });
    known.current = summary(scene()!);
  }, [elements]);
  // The canvas turns screen positions into drawing positions from where it was last seen, so it is told when the page moves.
  const wrapper = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const refresh = () => api.current?.refresh();
    const resized = new ResizeObserver(refresh);
    const paper = wrapper.current?.closest(".paper");
    if (paper) resized.observe(paper);
    window.addEventListener("scroll", refresh, true);
    return () => { resized.disconnect(); window.removeEventListener("scroll", refresh, true); };
  }, []);
  return (
    <div className="sketch" ref={wrapper} onPointerEnter={() => api.current?.refresh()}>
      <Excalidraw
        excalidrawAPI={(value) => { api.current = value; }}
        initialData={{ elements: restoreElements(elements as never, null), scrollToContent: true }}
        viewModeEnabled={readOnly}
        UIOptions={{ tools: { image: false }, canvasActions: { loadScene: false, saveToActiveFile: false, export: false, saveAsImage: false, toggleTheme: false } }}
        onChange={() => {
          const all = scene();
          if (!all || summary(all) === known.current) return;
          known.current = summary(all);
          onChange(JSON.parse(JSON.stringify(all)));
        }} />
    </div>
  );
}
