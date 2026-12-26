import functionPlotModule from "function-plot";
import katex from "katex";
import mermaid from "mermaid";
import { getStroke } from "perfect-freehand";
import uPlot from "uplot";
import { compile, sample } from "../math.ts";
import { sanitiseSvg } from "../svg.ts";

// The package is CommonJS without an exports map, so Vite may hand back the whole module.
const functionPlot = (functionPlotModule as unknown as { default?: typeof functionPlotModule }).default ?? functionPlotModule;

const violations: string[] = [];
document.addEventListener("securitypolicyviolation", (e) => violations.push(`${e.violatedDirective} ${e.blockedURI}`));

const settings: Parameters<typeof mermaid.initialize>[0] & { htmlLabels: boolean } = {
  startOnLoad: false, securityLevel: "strict", htmlLabels: false, maxTextSize: 50_000, maxEdges: 500,
  secure: ["secure", "securityLevel", "startOnLoad", "maxTextSize", "maxEdges", "htmlLabels", "theme", "themeCSS", "themeVariables", "fontFamily"],
};
mermaid.initialize(settings);

const host = () => document.body.appendChild(document.createElement("div"));
let count = 0;
let lastValid: { source: string; svg: string } | null = null;

const renderMermaid = async (source: string) => {
  try {
    await mermaid.parse(source);
    const safe = sanitiseSvg((await mermaid.render(`m${count++}`, source)).svg);
    if (!safe.ok) throw new Error(safe.error);
    lastValid = { source, svg: safe.svg };
    return { stale: false, ...lastValid, error: null };
  } catch (error) {
    return { stale: true, source, svg: lastValid?.svg ?? null, error: String(error) };
  }
};

const renderMermaidRaw = async (source: string) => (await mermaid.render(`r${count++}`, source)).svg;

const showInline = (svg: string) => { host().innerHTML = svg; };
const showAsImage = (svg: string) => new Promise<number>((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image.naturalWidth);
  image.onerror = () => reject(new Error("image failed"));
  image.src = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  host().append(image);
});

const plotWithFunctionPlot = (useString: boolean) => {
  const target = host();
  const f = compile("a*(x-b)^2", ["a", "b", "x"]);
  if (!f.ok) throw new Error(f.error);
  try {
    functionPlot({
      target, width: 400, height: 250, xAxis: { domain: [-1, 5] }, yAxis: { domain: [-1, 9] },
      data: useString ? [{ fn: "(x-2)^2" }]
        : [{ fn: (scope: { x?: number }) => f.evaluate({ a: 1, b: 2, x: scope.x! }), sampler: "builtIn" as const, graphType: "polyline" as const }],
    });
    return { drawn: (target.querySelector("path.line")?.getAttribute("d") ?? "").length > 20, error: null };
  } catch (error) {
    return { drawn: false, error: String(error) };
  }
};

const plotWithUplot = () => {
  const f = compile("a*(x-b)^2", ["a", "b", "x"]);
  if (!f.ok) throw new Error(f.error);
  const points = sample(f.evaluate, { a: 1, b: 2 }, [-1, 5], 200);
  const target = host();
  new uPlot({ width: 400, height: 250, scales: { x: { time: false } }, series: [{}, { stroke: "#42634b" }] },
    [points.map((p) => p[0]), points.map((p) => p[1])], target);
  return target.querySelector("canvas") !== null;
};

type InkPoint = [number, number, number];
const strokes: { pointer: string; points: InkPoint[] }[] = [];
const pad = host();
pad.id = "pad";
Object.assign(pad.style, { width: "600px", height: "300px", touchAction: "none", background: "#faf6eb" });
pad.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300"></svg>`;
const active = new Map<number, InkPoint[]>();
const at = (e: PointerEvent): InkPoint => {
  const box = pad.getBoundingClientRect();
  return [Math.round(e.clientX - box.left), Math.round(e.clientY - box.top), Math.round((e.pressure || 0.5) * 100) / 100];
};
pad.addEventListener("pointerdown", (e) => active.set(e.pointerId, [at(e)]));
pad.addEventListener("pointermove", (e) => active.get(e.pointerId)?.push(...(e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]).map(at)));
const finish = (e: PointerEvent) => {
  const points = active.get(e.pointerId);
  if (!points) return;
  active.delete(e.pointerId);
  strokes.push({ pointer: e.pointerType, points });
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const outline = getStroke(points, { size: 6, simulatePressure: e.pointerType === "mouse" });
  path.setAttribute("d", `M${outline.map((p) => p.map((n) => n!.toFixed(1)).join(",")).join("L")}Z`);
  pad.querySelector("svg")!.append(path);
};
pad.addEventListener("pointerup", finish);
pad.addEventListener("pointercancel", finish);

const equation = (latex: string) => {
  const target = host();
  katex.render(latex, target, { throwOnError: false, trust: false, maxExpand: 200, maxSize: 20 });
  return { html: target.innerHTML, error: target.querySelector(".katex-error")?.getAttribute("title") ?? null };
};

// The debugger lifts the eval restriction while page.evaluate runs, so policy checks must start from a timer.
const fromPage = <T>(work: () => T) => new Promise<T>((resolve) => setTimeout(() => resolve(work())));

export const api = {
  plots: () => fromPage(() => ({
    functionPlotText: plotWithFunctionPlot(true), functionPlotOwnEvaluator: plotWithFunctionPlot(false), uplot: plotWithUplot(),
  })),
  violations, sanitiseSvg, renderMermaid, renderMermaidRaw, showInline, showAsImage,
  equation, strokes,
};
export type Api = typeof api;
Object.assign(window, { ink: api });
