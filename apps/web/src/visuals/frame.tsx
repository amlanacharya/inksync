import { patchVisual, readVisualData, visuals, type VisualData } from "@inksync/content/visuals";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import katex from "katex";
import { createContext, lazy, Suspense, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import * as Y from "yjs";
import { mermaidSvg, svgSource } from "./draw-source.ts";
import { ChartForm, PlotForm, VectorsForm } from "./forms.tsx";
import { InkPad } from "./ink.tsx";
import { KINDS, type Kind } from "./kinds.ts";
import { chartSvg, inkSvg, plotSvg, vectorsSvg, type Drawn } from "./render.ts";

const Sketch = lazy(() => import("./sketch.tsx"));

export type VisualContextValue = { document: Y.Doc; opened: Set<string> };
export const VisualContext = createContext<VisualContextValue>(null!);

const useVisual = (document: Y.Doc, id: string) => {
  const store = useMemo(() => {
    let value = readVisualData(document, id);
    return {
      subscribe: (changed: () => void) => {
        const read = () => { value = readVisualData(document, id); changed(); };
        visuals(document).observeDeep(read);
        read();
        return () => visuals(document).unobserveDeep(read);
      },
      get: () => value,
    };
  }, [document, id]);
  return useSyncExternalStore(store.subscribe, store.get);
};

export const mathHtml = (latex: string, displayMode: boolean): { ok: true; html: string } | { ok: false; error: string } => {
  try {
    return { ok: true, html: katex.renderToString(latex, { displayMode, throwOnError: true, trust: false, maxExpand: 500, output: "htmlAndMathml" }) };
  } catch (error) {
    return { ok: false, error: String((error as Error).message).replace("KaTeX parse error: ", "") };
  }
};

// Draws the current definition. Equations and sketches are handled by their own editors.
const draw = async (v: VisualData): Promise<Drawn | null> => {
  const p = v.payload as never;
  switch (v.type as Kind) {
    case "function_plot": return plotSvg(p);
    case "vectors": return vectorsSvg(p);
    case "chart": return chartSvg(p);
    case "handwriting": return inkSvg((v.payload.strokes ?? []) as never);
    case "mermaid": return mermaidSvg(v.id, String(v.payload.source ?? ""));
    case "svg": return svgSource(String(v.payload.source ?? ""));
    default: return null;
  }
};

// While these are being drawn on, the drawing surface is the picture.
const SURFACES = new Set(["handwriting", "sketch", "wireframe"]);

const Editor = ({ data, change, editable }: { data: VisualData; change: (patch: Record<string, unknown>) => void; editable: boolean }) => {
  const payload = data.payload as never;
  const text = (key: string) => String(data.payload[key] ?? "");
  switch (data.type as Kind) {
    case "equation": return <label>LaTeX<textarea rows={3} spellCheck={false} value={text("latex")} onChange={(e) => change({ latex: e.target.value })} /></label>;
    case "function_plot": return <PlotForm payload={payload} change={change} />;
    case "vectors": return <VectorsForm payload={payload} change={change} />;
    case "chart": return <ChartForm payload={payload} change={change} />;
    case "mermaid": return <label>Diagram source<textarea rows={6} spellCheck={false} value={text("source")} onChange={(e) => change({ source: e.target.value })} /></label>;
    case "svg": return <>
      <label>SVG file<input type="file" accept=".svg,image/svg+xml" onChange={(e) => { void e.target.files?.[0]?.text().then((source) => change({ source })); }} /></label>
      <label>SVG source<textarea rows={6} spellCheck={false} value={text("source")} onChange={(e) => change({ source: e.target.value })} /></label>
    </>;
    case "handwriting": return <InkPad payload={payload} change={change} />;
    case "wireframe": case "sketch": return <>
      {data.type === "wireframe" && <label>Screen size<select value={text("frame") || "phone"} onChange={(e) => change({ frame: e.target.value })}>
        <option value="phone">Phone</option><option value="tablet">Tablet</option><option value="desktop">Desktop</option></select></label>}
      <div className={`canvas ${data.type === "wireframe" ? text("frame") : ""}`}>
        <Suspense fallback={<p role="status">Opening the canvas</p>}><Sketch elements={(data.payload.elements ?? []) as unknown[]} readOnly={!editable} onChange={(elements) => change({ elements })} /></Suspense>
      </div>
    </>;
    default: return null;
  }
};

export const VisualView = ({ node, editor, deleteNode }: NodeViewProps) => {
  const { document, opened } = useContext(VisualContext);
  const id = String(node.attrs.id);
  const data = useVisual(document, id);
  const [open, setOpen] = useState(() => opened.delete(id));
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const history = useRef<Y.UndoManager | null>(null);
  const editable = editor.isEditable;
  const payload = data && JSON.stringify(data.payload);

  useEffect(() => {
    const entry = visuals(document).get(id);
    if (!open || !entry) return;
    history.current = new Y.UndoManager(entry, { trackedOrigins: new Set(["local"]), captureTimeout: SURFACES.has(String(node.attrs.kind)) ? 0 : 500 });
    return () => history.current?.destroy();
  }, [document, id, open]);

  useEffect(() => {
    if (!data || data.opaque !== undefined) return;
    let current = true;
    void draw(data).then((result) => {
      if (!current) return;
      setDrawn(result);
      // The picture that is exported follows the definition. A broken definition keeps the last good picture.
      if (result?.ok && editor.isEditable && result.svg !== data.svg) patchVisual(document, id, { svg: result.svg }, "derived");
    });
    return () => { current = false; };
  }, [payload]);

  if (!data) return <NodeViewWrapper className="visual" contentEditable={false}><p>This visual has no definition.</p></NodeViewWrapper>;
  const kind = data.type in KINDS && data.opaque === undefined ? (data.type as Kind) : null;
  const name = kind ? KINDS[kind] : "Unsupported visual";
  const change = (patch: Record<string, unknown>) => {
    patchVisual(document, id, { payload: patch });
    if (!patch.elements) return;
    void import("./sketch.tsx").then(async ({ drawingSvg }) => patchVisual(document, id, { svg: await drawingSvg(patch.elements as unknown[]) }, "derived"));
  };
  const math = kind === "equation" ? mathHtml(String(data.payload.latex ?? ""), true) : null;
  const error = math && !math.ok ? math.error : drawn && !drawn.ok ? drawn.error : null;
  return (
    <NodeViewWrapper className="visual" contentEditable={false}>
      <figure aria-label={`${name}${data.caption ? `: ${data.caption}` : ""}`}>
        <div className="visual-head">
          <strong>{name}</strong>
          {kind && editable && <button aria-label={`${open ? "Done editing" : "Edit"} ${name}`} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Done" : "Edit"}</button>}
          {open && <>
            <button aria-label={`Undo ${name} change`} onClick={() => history.current?.undo()}>Undo</button>
            <button aria-label={`Redo ${name} change`} onClick={() => history.current?.redo()}>Redo</button>
          </>}
          {editable && <button aria-label={`Remove ${name}`} onClick={deleteNode}>Remove</button>}
        </div>
        {!kind && <p>This was made by another version of InkSync. It is kept unchanged.</p>}
        {math?.ok && (data.payload.latex ? <div className="math" dangerouslySetInnerHTML={{ __html: math.html }} /> : <p className="empty">An empty equation.</p>)}
        {data.svg && !(open && SURFACES.has(data.type)) && <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(data.svg)}`} alt={data.description || data.caption || name} draggable={false} />}
        {error && <p className="problem" role="alert">{error}{data.svg ? " Showing the last good picture." : ""}</p>}
        {drawn?.ok && drawn.warnings?.map((w) => <p className="notice" key={w}>{w}</p>)}
        {open && editable && kind && <div className="visual-form">
          <Editor data={data} change={change} editable={editable} />
          <label>Caption<input value={data.caption} maxLength={300} onChange={(e) => patchVisual(document, id, { caption: e.target.value })} /></label>
          <label>Description for screen readers<input value={data.description ?? ""} maxLength={1000} onChange={(e) => patchVisual(document, id, { description: e.target.value })} /></label>
        </div>}
        {data.caption && <figcaption>{data.caption}</figcaption>}
      </figure>
    </NodeViewWrapper>
  );
};
