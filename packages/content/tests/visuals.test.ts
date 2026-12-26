import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { patchVisual, readVisualData } from "../src/visuals.ts";

const merged = (a: Y.Doc, b: Y.Doc) => {
  const [fromA, fromB] = [Y.encodeStateAsUpdate(a), Y.encodeStateAsUpdate(b)];
  Y.applyUpdate(a, fromB);
  Y.applyUpdate(b, fromA);
  expect(readVisualData(a, "v")).toEqual(readVisualData(b, "v"));
  return readVisualData(a, "v")!;
};
const two = (payload: Record<string, unknown>) => {
  const a = new Y.Doc();
  patchVisual(a, "v", { type: "sketch", payload });
  const b = new Y.Doc();
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
  return [a, b] as const;
};

describe("two people changing one visual", () => {
  it("keeps a move and a new label of the same shape", () => {
    const shape = { id: "s", type: "rectangle", x: 0, y: 0, label: "a" };
    const [a, b] = two({ elements: [shape] });
    patchVisual(a, "v", { payload: { elements: [{ ...shape, x: 50 }] } });
    patchVisual(b, "v", { payload: { elements: [{ ...shape, label: "b" }] } });
    expect(merged(a, b).payload.elements).toEqual([{ ...shape, x: 50, label: "b" }]);
  });

  it("keeps both of two different parameters and both edits to source", () => {
    const [a, b] = two({ parameters: { a: 1, b: 1 }, source: "one\ntwo\n" });
    patchVisual(a, "v", { payload: { parameters: { a: 2, b: 1 }, source: "ONE\ntwo\n" } });
    patchVisual(b, "v", { payload: { parameters: { a: 1, b: 3 }, source: "one\ntwo\nthree\n" } });
    expect(merged(a, b).payload).toEqual({ parameters: { a: 2, b: 3 }, source: "ONE\ntwo\nthree\n" });
  });

  it("keeps strokes drawn while others are erased, in order", () => {
    const stroke = (id: string) => ({ id, points: [[0, 0], [1, 1]] });
    const [a, b] = two({ strokes: [stroke("1"), stroke("2")] });
    patchVisual(a, "v", { payload: { strokes: [stroke("2")] } });
    patchVisual(b, "v", { payload: { strokes: [stroke("1"), stroke("2"), stroke("3")] } });
    expect((merged(a, b).payload.strokes as { id: string }[]).map((s) => s.id)).toEqual(["2", "3"]);
  });
});
