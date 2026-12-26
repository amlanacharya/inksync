import "./asset-path.ts";
import { Excalidraw, exportToSvg, restoreElements } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import { useEffect, useRef } from "react";

type Element = Record<string, unknown> & { id: string; version: number; isDeleted?: boolean };
type Api = Parameters<NonNullable<Parameters<typeof Excalidraw>[0]["excalidrawAPI"]>>[0];

const stable = (elements: readonly Element[]) => JSON.stringify(elements.map((e) => [e.id, e.version, e.versionNonce, e.x, e.y, e.text, e.isDeleted]));

export const drawingSvg = async (elements: unknown[]) => {
  const visible = (elements as Element[]).filter((e) => !e.isDeleted);
  if (!visible.length) return "";
  const svg = await exportToSvg({ elements: visible as never, appState: { exportBackground: true, viewBackgroundColor: "#ffffff" }, files: null });
  return new XMLSerializer().serializeToString(svg);
};

export default function Sketch({ elements, readOnly, onChange }: { elements: unknown[]; readOnly: boolean; onChange: (elements: unknown[]) => void }) {
  const api = useRef<Api | null>(null);
  const known = useRef(stable(elements as Element[]));
  // Changes from elsewhere are put on the canvas.
  useEffect(() => {
    const next = stable(elements as Element[]);
    if (next === known.current) return;
    known.current = next;
    api.current?.updateScene({ elements: restoreElements(elements as never, null) });
  }, [elements]);
  return (
    <div className="sketch">
      <Excalidraw
        excalidrawAPI={(value) => { api.current = value; }}
        initialData={{ elements: restoreElements(elements as never, null), scrollToContent: true }}
        viewModeEnabled={readOnly}
        UIOptions={{ tools: { image: false }, canvasActions: { loadScene: false, saveToActiveFile: false, export: false, saveAsImage: false, toggleTheme: false } }}
        onChange={() => {
          const all = api.current?.getSceneElementsIncludingDeleted() as unknown as Element[] | undefined;
          if (!all) return;
          const next = stable(all);
          if (next === known.current) return;
          known.current = next;
          onChange(JSON.parse(JSON.stringify(all)));
        }} />
    </div>
  );
}
