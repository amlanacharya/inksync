import { useRef, useState } from "react";
import { shortId } from "./kinds.ts";
import { INK, strokePath, type Stroke } from "./render.ts";

export const InkPad = ({ payload, change }: { payload: { strokes: Stroke[]; transcription: string }; change: (patch: Record<string, unknown>) => void }) => {
  const [mode, setMode] = useState<"draw" | "erase">("draw");
  const [live, setLive] = useState<number[][] | null>(null);
  const points = useRef<number[][] | null>(null);
  const pointer = useRef<number | null>(null);
  const penSeen = useRef(false);
  const strokes = payload.strokes;

  const at = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const scale = INK.width / box.width;
    return [(e.clientX - box.left) * scale, (e.clientY - box.top) * scale, e.pressure || 0.5].map((n) => Math.round(n * 100) / 100);
  };
  const erase = ([x, y]: number[]) => {
    const kept = strokes.filter((s) => !s.points.some((p) => Math.hypot(p[0]! - x!, p[1]! - y!) < 12));
    if (kept.length !== strokes.length) change({ strokes: kept });
  };
  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "pen") penSeen.current = true;
    // Once a pen is in use, a resting hand must not draw.
    if (pointer.current !== null || (e.pointerType === "touch" && penSeen.current) || e.button > 0) return;
    pointer.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (mode === "erase") return erase(at(e));
    points.current = [at(e)];
    setLive(points.current);
  };
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerId !== pointer.current) return;
    if (mode === "erase") return erase(at(e));
    points.current = [...points.current!, at(e)];
    setLive(points.current);
  };
  // Also runs when the pointer is cancelled or lost, so that a started line is never thrown away.
  const up = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerId !== pointer.current) return;
    pointer.current = null;
    if (points.current) change({ strokes: [...strokes, { id: shortId(), points: points.current }] });
    points.current = null;
    setLive(null);
  };
  return (
    <>
      <div className="actions">
        <button aria-pressed={mode === "draw"} onClick={() => setMode("draw")}>Pen</button>
        <button aria-pressed={mode === "erase"} onClick={() => setMode("erase")}>Eraser</button>
        <button disabled={!strokes.length} onClick={() => change({ strokes: [] })}>Clear</button>
      </div>
      <svg className="ink" role="img" aria-label={`Writing area, ${strokes.length} strokes`} viewBox={`0 0 ${INK.width} ${INK.height}`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}>
        {strokes.map((s) => <path key={s.id} d={strokePath(s)} />)}
        {live && <path d={strokePath({ points: live })} />}
      </svg>
      <label>Typed transcription<textarea rows={2} value={payload.transcription} onChange={(e) => change({ transcription: e.target.value })} />
        <small>Type what you wrote, so that it can be searched and read aloud.</small></label>
    </>
  );
};
