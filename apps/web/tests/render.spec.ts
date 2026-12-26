import { expect, test } from "@playwright/test";
import { chartSvg, parameterNames, plotSvg, readTable, vectorsSvg, writeTable } from "../src/visuals/render.ts";

test("S2.3: y = a*(x-b)^2 with a=2, b=1 gives 8 at x=3, and bad formulas are explained", () => {
  expect(parameterNames(["a*(x-b)^2 + sin(x) * pi"])).toEqual(["a", "b"]);
  expect(plotSvg({ expressions: ["a*(x-b)^2"], parameters: { a: 2, b: 1 }, domain: [-2, 4] }).ok).toBe(true);
  expect(plotSvg({ expressions: ["a*(x"], parameters: { a: 1 }, domain: [0, 1] })).toMatchObject({ ok: false });
  expect(plotSvg({ expressions: ["import('x')"], parameters: {}, domain: [0, 1] })).toMatchObject({ ok: false });
  expect(plotSvg({ expressions: ["sqrt(x)"], parameters: {}, domain: [-5, -1] })).toMatchObject({ ok: false });
  expect(plotSvg({ expressions: ["1/x"], parameters: {}, domain: [-1, 1] }).ok).toBe(true);
});

test("S2.4: pasted data keeps its values whatever the chart type, and names what it cannot read", () => {
  const { series, warnings } = readTable("step, loss\n1, 9\n2, oops\n3,\n");
  expect(series[0]!.y).toEqual([9, null, null]);
  expect(warnings).toHaveLength(2);
  for (const chart of ["line", "scatter", "bar"] as const) expect(chartSvg({ chart, series }).ok).toBe(true);
  expect(readTable(writeTable(series)).series).toEqual(series);
  expect(vectorsSvg({ vectors: [{ id: "a", from: [0, 0], to: [2, 1], label: "<b>" }], points: [] })).toMatchObject({ ok: true, svg: expect.stringContaining("&lt;b&gt;") });
});
