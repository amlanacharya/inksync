import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const text = readFileSync("../docs/architecture/05-backlog.md", "utf8");
const slices = [...text.matchAll(/^\| (S\d\.\d) \|(.+)\|$/gm)].map(([, id, rest]) => {
  const [, requirements, needs, , tests] = rest!.split(" | ").map((s) => s.trim()) as [string, string, string, string, string];
  return { id: id!, requirements: requirements.split(", "), needs: needs === "-" ? [] : needs.split(", "), tests: tests.split(", ") };
});
const numbered = (letter: string, count: number) => Array.from({ length: count }, (_, i) => letter + String(i + 1).padStart(2, "0"));

describe("E10 backlog traceability", () => {
  it("covers every requirement and acceptance test", () => {
    expect([...new Set(slices.flatMap((s) => s.requirements))].sort()).toEqual(numbered("R", 26));
    expect([...new Set(slices.flatMap((s) => s.tests))].filter((t) => t !== "-").sort()).toEqual(numbered("T", 20));
  });

  it("covers each acceptance test's own requirements in slices that run it", () => {
    const matrix = readFileSync("../docs/06-Acceptance.md", "utf8");
    const missing = [...matrix.matchAll(/^\| (T\d\d) \| ([R\d –]+) \|/gm)].flatMap(([, test, requirements]) =>
      requirements!.trim().split(" ").filter((r) => !slices.some((s) => s.tests.includes(test!) && s.requirements.includes(r))).map((r) => `${test} ${r}`));
    expect(missing).toEqual([]);
  });

  it("orders slices so that each one follows what it needs", () => {
    const position = new Map(slices.map((s, i) => [s.id, i]));
    for (const s of slices) for (const need of s.needs) expect(position.get(need), `${s.id} needs ${need}`).toBeLessThan(position.get(s.id)!);
  });
});
