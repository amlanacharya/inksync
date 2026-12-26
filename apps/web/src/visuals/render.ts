import { compile, sample } from "@inksync/math";
import { getStroke } from "perfect-freehand";

// Each kind is drawn as a plain SVG string. The same picture is shown in the page and written to the export.
export type Drawn = { ok: true; svg: string; warnings?: string[] } | { ok: false; error: string };

export const escape = (text: unknown) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const COLOURS = ["#35523d", "#9b2c1f", "#245a8d", "#7a4b00", "#5b3a86", "#00666b"];
const WIDTH = 640;
const HEIGHT = 400;
const PAD = 48;

const round = (n: number) => Math.round(n * 100) / 100;
const frame = (body: string, width = WIDTH, height = HEIGHT) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="system-ui, sans-serif" font-size="13" fill="#292c33"><rect width="${width}" height="${height}" fill="#fff"/>${body}</svg>`;

const ticks = (from: number, to: number) => {
  const raw = (to - from) / 6;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = power * ([1, 2, 5, 10].find((m) => m * power >= raw) ?? 10);
  const out: number[] = [];
  for (let t = Math.ceil(from / step) * step; t <= to + step / 1e6 && out.length < 20; t += step) out.push(Math.round(t / step) * step);
  return out;
};
const label = (n: number) => String(Number(n.toPrecision(6)));

type Range = [number, number];
const widen = ([a, b]: Range): Range => (a === b ? [a - 1, b + 1] : [a, b]);
const extent = (values: number[]): Range => widen(values.length ? [Math.min(...values), Math.max(...values)] : [0, 1]);

const axes = (x: Range, y: Range, names?: string[]) => {
  const px = (v: number) => round(PAD + ((v - x[0]) / (x[1] - x[0])) * (WIDTH - 2 * PAD));
  const py = (v: number) => round(HEIGHT - PAD - ((v - y[0]) / (y[1] - y[0])) * (HEIGHT - 2 * PAD));
  const xs = names ? names.map((name, i) => `<text x="${px(i)}" y="${HEIGHT - PAD + 18}" text-anchor="middle">${escape(name)}</text>`)
    : ticks(...x).map((t) => `<line x1="${px(t)}" y1="${PAD}" x2="${px(t)}" y2="${HEIGHT - PAD}" stroke="#e4dfd2"/><text x="${px(t)}" y="${HEIGHT - PAD + 18}" text-anchor="middle">${label(t)}</text>`);
  const ys = ticks(...y).map((t) => `<line x1="${PAD}" y1="${py(t)}" x2="${WIDTH - PAD}" y2="${py(t)}" stroke="#e4dfd2"/><text x="${PAD - 8}" y="${py(t) + 4}" text-anchor="end">${label(t)}</text>`);
  const zero = [x[0] < 0 && x[1] > 0 && !names ? `<line x1="${px(0)}" y1="${PAD}" x2="${px(0)}" y2="${HEIGHT - PAD}" stroke="#8b8f86"/>` : "", y[0] < 0 && y[1] > 0 ? `<line x1="${PAD}" y1="${py(0)}" x2="${WIDTH - PAD}" y2="${py(0)}" stroke="#8b8f86"/>` : ""];
  return { px, py, grid: [...xs, ...ys, ...zero].join("") + `<rect x="${PAD}" y="${PAD}" width="${WIDTH - 2 * PAD}" height="${HEIGHT - 2 * PAD}" fill="none" stroke="#8b8f86"/>` };
};

const legend = (names: string[]) => names.map((name, i) => `<text x="${PAD + i * 150}" y="${PAD - 14}" fill="${COLOURS[i % COLOURS.length]}">${escape(name.slice(0, 22))}</text>`).join("");

export type Plot = { expressions: string[]; parameters: Record<string, number>; domain: Range; range?: Range; sliders?: Record<string, Range> };
const CONSTANTS = new Set(["x", "e", "pi"]);
export const parameterNames = (expressions: string[]) => [...new Set(expressions.join(" ").match(/(?<![a-zA-Z0-9_])[a-zA-Z](?![a-zA-Z0-9_(])/g) ?? [])].filter((n) => !CONSTANTS.has(n)).sort();

export const compileAll = ({ expressions, parameters }: Pick<Plot, "expressions" | "parameters">) => expressions.map((source) => {
  const compiled = compile(source, ["x", ...Object.keys(parameters)]);
  return { source, compiled };
});

export const plotSvg = (plot: Plot): Drawn => {
  if (!(plot.domain[0] < plot.domain[1])) return { ok: false, error: "The start of the x range must be below its end." };
  if (!plot.expressions.length) return { ok: false, error: "Type a formula in x, such as a*(x-b)^2." };
  const lines = [];
  for (const { source, compiled } of compileAll(plot)) {
    if (!compiled.ok) return { ok: false, error: `Cannot read "${source}". ${compiled.error.replace(/_/g, " ")}` };
    lines.push(sample(compiled.evaluate, plot.parameters, plot.domain, 401));
  }
  const values = lines.flat().flatMap(([, y]) => (y === null ? [] : [y])).sort((a, b) => a - b);
  if (!values.length) return { ok: false, error: "The formula has no value anywhere in this x range." };
  // The far tails of a formula such as 1/x would otherwise flatten the rest of the picture.
  const at = (q: number) => values[Math.round(q * (values.length - 1))]!;
  const spread = at(0.98) - at(0.02);
  const y = plot.range ?? widen([Math.max(values[0]!, at(0.02) - spread), Math.min(values.at(-1)!, at(0.98) + spread)]);
  const { px, py, grid } = axes(plot.domain, y);
  const paths = lines.map((points, i) => {
    let d = "";
    let drawing = false;
    for (const [x, v] of points) {
      if (v === null || v < y[0] - spread || v > y[1] + spread) { drawing = false; continue; }
      d += `${drawing ? "L" : "M"}${px(x)} ${py(v)}`;
      drawing = true;
    }
    return `<path d="${d}" fill="none" stroke="${COLOURS[i % COLOURS.length]}" stroke-width="2.5" clip-path="url(#area)"/>`;
  });
  const clip = `<clipPath id="area"><rect x="${PAD}" y="${PAD}" width="${WIDTH - 2 * PAD}" height="${HEIGHT - 2 * PAD}"/></clipPath>`;
  return { ok: true, svg: frame(clip + grid + paths.join("") + legend(plot.expressions.map((e) => `y = ${e}`))) };
};

export type Vectors = { vectors: { id: string; from: Range; to: Range; label?: string }[]; points: Range[] };
export const vectorsSvg = ({ vectors, points }: Vectors): Drawn => {
  const all = [...vectors.flatMap((v) => [v.from, v.to]), ...points];
  if (!all.length) return { ok: false, error: "Add a vector such as 0,0 -> 2,1 or a point such as 1,3." };
  // One unit is the same length in both directions, so that angles look right.
  const xs = [0, ...all.map((p) => p[0])];
  const ys = [0, ...all.map((p) => p[1])];
  const span = Math.max(Math.max(...xs) - Math.min(...xs), (Math.max(...ys) - Math.min(...ys)) * ((WIDTH - 2 * PAD) / (HEIGHT - 2 * PAD)), 1) * 1.15;
  const middle = (v: number[]) => (Math.max(...v) + Math.min(...v)) / 2;
  const half = [span / 2, (span / 2) * ((HEIGHT - 2 * PAD) / (WIDTH - 2 * PAD))];
  const { px, py, grid } = axes([middle(xs) - half[0]!, middle(xs) + half[0]!], [middle(ys) - half[1]!, middle(ys) + half[1]!]);
  const arrows = vectors.map(({ from, to, label: name }, i) => {
    const [x1, y1, x2, y2] = [px(from[0]), py(from[1]), px(to[0]), py(to[1])];
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const wing = (side: number) => `${round(x2 - 11 * Math.cos(angle + side))} ${round(y2 - 11 * Math.sin(angle + side))}`;
    const colour = COLOURS[i % COLOURS.length];
    return `<path d="M${x1} ${y1}L${x2} ${y2}M${wing(0.4)}L${x2} ${y2}L${wing(-0.4)}" fill="none" stroke="${colour}" stroke-width="2.5"/>`
      + (name ? `<text x="${round((x1 + x2) / 2 + 8)}" y="${round((y1 + y2) / 2 - 8)}" fill="${colour}">${escape(name)}</text>` : "");
  });
  const dots = points.map(([x, y]) => `<circle cx="${px(x)}" cy="${py(y)}" r="4.5" fill="#292c33"/><text x="${px(x) + 7}" y="${py(y) - 7}">(${label(x)}, ${label(y)})</text>`);
  return { ok: true, svg: frame(grid + arrows.join("") + dots.join("")) };
};

export type Series = { name: string; x: (number | string)[]; y: (number | null)[] };
export type Chart = { chart: "scatter" | "line" | "bar"; series: Series[]; x_label?: string; y_label?: string };

// Rows pasted from a spreadsheet or CSV. The first row names the columns, the first column is x.
export const readTable = (text: string): { series: Series[]; warnings: string[] } => {
  const rows = text.split("\n").filter((r) => r.trim()).map((r) => r.split(r.includes("\t") ? "\t" : ",").map((c) => c.trim()));
  if (rows.length < 2 || rows[0]!.length < 2) return { series: [], warnings: ["Paste a header row and at least one row with two columns."] };
  const [head, ...body] = rows as [string[], ...string[][]];
  const numeric = body.every((r) => r[0] !== "" && Number.isFinite(Number(r[0])));
  const warnings: string[] = [];
  const series = head.slice(1).map((name, c) => ({
    name: name || `Series ${c + 1}`,
    x: body.map((r) => (numeric ? Number(r[0]) : (r[0] ?? ""))),
    y: body.map((r, i) => {
      const cell = r[c + 1] ?? "";
      if (cell !== "" && Number.isFinite(Number(cell))) return Number(cell);
      warnings.push(`Row ${i + 2}, ${name || c + 1}: ${cell ? `"${cell}" is not a number` : "no value"}. It is left as a gap.`);
      return null;
    }),
  }));
  return { series, warnings: warnings.slice(0, 5) };
};
export const writeTable = (series: Series[]) =>
  series.length ? [["x", ...series.map((s) => s.name)], ...series[0]!.x.map((x, i) => [x, ...series.map((s) => s.y[i] ?? "")])].map((r) => r.join(", ")).join("\n") : "";

export const chartSvg = ({ chart, series }: Chart): Drawn => {
  const values = series.flatMap((s) => s.y.filter((v): v is number => v !== null));
  if (!values.length) return { ok: false, error: "There are no numbers to draw yet." };
  const named = chart === "bar" || series.some((s) => s.x.some((x) => typeof x === "string"));
  const names = series[0]!.x.map(String);
  const x: Range = named ? [-0.5, names.length - 0.5] : extent(series.flatMap((s) => s.x as number[]));
  const [low, high] = extent(values);
  const y: Range = chart === "bar" ? widen([Math.min(0, low), Math.max(0, high)]) : [low - (high - low) * 0.05, high + (high - low) * 0.05];
  const { px, py, grid } = axes(x, y, named ? names.slice(0, 40) : undefined);
  const wide = (px(1) - px(0)) * 0.8 / series.length;
  const marks = series.map((s, i) => {
    const colour = COLOURS[i % COLOURS.length];
    const points = s.y.flatMap((v, k) => (v === null ? [null] : [[px(named ? k : (s.x[k] as number)), py(v)] as const]));
    if (chart === "bar") return points.map((p) => (p ? `<rect x="${round(p[0] - (wide * series.length) / 2 + i * wide)}" y="${Math.min(p[1], py(0))}" width="${round(wide)}" height="${round(Math.abs(py(0) - p[1]))}" fill="${colour}"/>` : "")).join("");
    const dots = points.map((p) => (p ? `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="${colour}"/>` : "")).join("");
    const line = chart === "line" ? `<path d="${points.map((p, k) => (p ? `${points[k - 1] ? "L" : "M"}${p[0]} ${p[1]}` : "")).join("")}" fill="none" stroke="${colour}" stroke-width="2.5"/>` : "";
    return line + dots;
  });
  return { ok: true, svg: frame(grid + marks.join("") + legend(series.map((s) => s.name))) };
};

export type Stroke = { id: string; points: number[][]; order?: number };
export const INK = { width: 640, height: 360 };

export const strokePath = ({ points }: Pick<Stroke, "points">) => {
  const outline = getStroke(points.map(([x, y, pressure]) => [x!, y!, pressure ?? 0.5]), { size: 5, thinning: 0.5, simulatePressure: points.every((p) => (p[2] ?? 0.5) === 0.5) });
  return outline.length ? `M${outline.map(([x, y]) => `${round(x!)} ${round(y!)}`).join("L")}Z` : "";
};
export const inkSvg = (strokes: Stroke[]): Drawn => ({
  ok: true,
  svg: frame(strokes.map((s) => `<path d="${strokePath(s)}" fill="#1f2a44"/>`).join(""), INK.width, Math.max(INK.height, ...strokes.flatMap((s) => s.points.map((p) => Math.ceil(p[1]!) + 8)))),
});
