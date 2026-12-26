import { useEffect, useState, type ReactNode } from "react";
import { compileAll, parameterNames, readTable, writeTable, type Chart, type Plot, type Vectors } from "./render.ts";
import { shortId } from "./kinds.ts";

export type FormProps<P> = { payload: P; change: (patch: Record<string, unknown>) => void };

// A text box whose content may be half typed. It follows the stored value only when that changes for another reason.
export const Draft = <T,>({ label, value, show, read, onRead, rows = 1, hint }: {
  label: string; value: T; show: (v: T) => string; read: (text: string) => T | null; onRead: (v: T) => void; rows?: number; hint?: ReactNode;
}) => {
  const [text, setText] = useState(() => show(value));
  const stored = JSON.stringify(value);
  useEffect(() => { setText((now) => (JSON.stringify(read(now)) === stored ? now : show(value))); }, [stored]);
  const type = (next: string) => { setText(next); const parsed = read(next); if (parsed !== null && JSON.stringify(parsed) !== stored) onRead(parsed); };
  return (
    <label>{label}
      {rows > 1 ? <textarea rows={rows} value={text} spellCheck={false} onChange={(e) => type(e.target.value)} />
        : <input value={text} spellCheck={false} inputMode={typeof value === "number" ? "decimal" : undefined} onChange={(e) => type(e.target.value)} />}
      {hint && <small>{hint}</small>}
    </label>
  );
};

const number = (text: string) => (text.trim() !== "" && Number.isFinite(Number(text)) ? Number(text) : null);
const NumberBox = ({ label, value, onRead }: { label: string; value: number; onRead: (v: number) => void }) =>
  <Draft label={label} value={value} show={String} read={number} onRead={onRead} />;

export const PlotForm = ({ payload, change }: FormProps<Plot>) => {
  const [x, setX] = useState("3");
  const names = parameterNames(payload.expressions);
  const at = number(x);
  const readouts = at === null ? [] : compileAll(payload).map(({ source, compiled }) => {
    const y = compiled.ok ? compiled.evaluate({ ...payload.parameters, x: at }) : Number.NaN;
    return { source, y: Number.isFinite(y) ? String(Number(y.toPrecision(8))) : "no value" };
  });
  const expressions = (next: string[]) => {
    const parameters = Object.fromEntries(parameterNames(next).map((n) => [n, payload.parameters[n] ?? 1]));
    change({ expressions: next, parameters });
  };
  return (
    <>
      <Draft label="Formulas in x, one per line" rows={3} value={payload.expressions} show={(v) => v.join("\n")}
        read={(t) => { const lines = t.split("\n").map((l) => l.trim().replace(/^y\s*=\s*/, "")).filter(Boolean); return lines.length ? lines.slice(0, 12) : null; }} onRead={expressions} />
      {names.map((name) => {
        const [low, high] = payload.sliders?.[name] ?? [-10, 10];
        const set = (v: number) => change({ parameters: { ...payload.parameters, [name]: v } });
        return (
          <div className="parameter" key={name}>
            <NumberBox label={name} value={payload.parameters[name] ?? 1} onRead={set} />
            <input type="range" aria-label={`${name} slider`} min={low} max={high} step={0.1} value={payload.parameters[name] ?? 1} onChange={(e) => set(Number(e.target.value))} />
          </div>
        );
      })}
      <div className="row">
        <NumberBox label="x from" value={payload.domain[0]} onRead={(v) => change({ domain: [v, payload.domain[1]] })} />
        <NumberBox label="x to" value={payload.domain[1]} onRead={(v) => change({ domain: [payload.domain[0], v] })} />
        <label>Value at x<input value={x} inputMode="decimal" onChange={(e) => setX(e.target.value)} /></label>
      </div>
      <output aria-label="Readout">{readouts.map((r) => <span key={r.source}>{r.source} = {r.y} at x = {x} </span>)}</output>
    </>
  );
};

const VECTOR = /^\s*\(?\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)?\s*->\s*\(?\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)?\s*(.*)$/;
const POINT = /^\s*\(?\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)?\s*$/;
type Parsed = { vectors: { from: number[]; to: number[]; label: string }[]; points: number[][] };
const parseVectors = (text: string): Parsed | null => {
  const out: Parsed = { vectors: [], points: [] };
  for (const line of text.split("\n").filter((l) => l.trim())) {
    const v = VECTOR.exec(line);
    const p = POINT.exec(line);
    const numbers = (v ?? p)?.slice(1, v ? 5 : 3).map(Number);
    if (!numbers || !numbers.every(Number.isFinite)) return null;
    if (v) out.vectors.push({ from: numbers.slice(0, 2), to: numbers.slice(2), label: v[5]!.trim() });
    else out.points.push(numbers);
  }
  return out;
};

export const VectorsForm = ({ payload, change }: FormProps<Vectors>) => (
  <Draft label="One per line" rows={5} hint="A vector is 0,0 -> 2,1 name. A point is 1,3."
    value={{ vectors: payload.vectors.map((v) => ({ from: v.from as number[], to: v.to as number[], label: v.label ?? "" })), points: (payload.points ?? []) as number[][] }}
    show={(v) => [...v.vectors.map((x) => `${x.from.join(",")} -> ${x.to.join(",")} ${x.label}`.trim()), ...v.points.map((p) => p.join(","))].join("\n")}
    read={parseVectors} onRead={(v) => change({ vectors: v.vectors.map((x, i) => ({ id: payload.vectors[i]?.id ?? shortId(), ...x })), points: v.points })} />
);

export const ChartForm = ({ payload, change }: FormProps<Chart>) => (
  <>
    <label>Chart type
      <select value={payload.chart} onChange={(e) => change({ chart: e.target.value })}>
        <option value="line">Line</option><option value="scatter">Scatter</option><option value="bar">Bar</option>
      </select>
    </label>
    <Draft label="Data" rows={6} hint="Paste from a spreadsheet, or type comma separated rows. The first row names the columns."
      value={payload.series} show={writeTable} read={(t) => { const { series } = readTable(t); return series.length ? series : null; }} onRead={(series) => change({ series })} />
  </>
);
