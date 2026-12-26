import "@excalidraw/excalidraw/index.css";
import { convertToExcalidrawElements, Excalidraw, exportToSvg, reconcileElements } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { createRoot } from "react-dom/client";

const root = document.body.appendChild(document.createElement("div"));
Object.assign(root.style, { width: "900px", height: "600px" });
let editor: ExcalidrawImperativeAPI;
const ready = new Promise<void>((resolve) => {
  createRoot(root).render(<Excalidraw excalidrawAPI={(value) => { editor = value; resolve(); }} />);
});

// Two people change different properties of one shape at the same time.
const concurrentEdit = async () => {
  await ready;
  const [shape] = convertToExcalidrawElements([{ type: "rectangle", id: "s1", x: 0, y: 0, width: 100, height: 60 }]);
  const moved = { ...shape!, x: 50, version: shape!.version + 1, versionNonce: 1 };
  const coloured = { ...shape!, backgroundColor: "#a6b59a", version: shape!.version + 1, versionNonce: 2 };
  const state = editor.getAppState();
  const [ann] = reconcileElements([moved], [coloured] as never, state);
  const [bob] = reconcileElements([coloured], [moved] as never, state);
  const pick = (e: typeof ann) => ({ x: e!.x, backgroundColor: e!.backgroundColor });
  return { ann: pick(ann), bob: pick(bob) };
};

const exportShapes = async () => {
  await ready;
  const elements = convertToExcalidrawElements([
    { type: "rectangle", id: "a", x: 0, y: 0, width: 120, height: 60, label: { text: "Query" } },
    { type: "rectangle", id: "b", x: 240, y: 0, width: 120, height: 60, label: { text: "Retrieve" } },
    { type: "arrow", x: 125, y: 30, width: 110, height: 0, start: { id: "a" }, end: { id: "b" } },
  ], { regenerateIds: false });
  const reopened = JSON.parse(JSON.stringify(elements)) as typeof elements;
  const arrow = reopened.find((e) => e.type === "arrow") as { startBinding?: { elementId: string }; endBinding?: { elementId: string } };
  const svg = await exportToSvg({ elements: reopened as never, files: null, appState: { exportBackground: false } });
  return { from: arrow.startBinding?.elementId, to: arrow.endBinding?.elementId, svgLength: svg.outerHTML.length, embedsFont: svg.outerHTML.includes("@font-face") };
};

Object.assign(window, { canvas: { ready, concurrentEdit, exportShapes } });
