// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  exportMarkdown, importMarkdown, meaning, splitBlocks, stabilise, tiptapRoundTrip,
} from "../src/markdown.ts";
import { record } from "../src/record.ts";

const dir = (p: string) => new URL(p, import.meta.url);
const load = (p: string) =>
  readdirSync(dir(p)).filter((f) => f.endsWith(".md")).map((f) => [f, readFileSync(dir(p + f), "utf8")] as const);
const fixtures = [...load("../fixtures/markdown/"), ...load("../../examples/notebook/pages/")];

describe("E1 Markdown round trip", () => {
  it("records which blocks Tiptap alone changes", () => {
    const report = fixtures.map(([name, md]) => {
      const blocks = splitBlocks(md);
      const imported = importMarkdown(md);
      const changed = blocks.filter((b) => meaning(safe(() => tiptapRoundTrip(b.source))) !== meaning(b.source));
      return {
        fixture: name, blocks: blocks.length, changedByTiptapAlone: changed.length,
        keptAsSource: imported.filter((b) => b.kind === "raw").length,
        examples: changed.map((b) => ({ type: b.type, in: b.source, out: safe(() => tiptapRoundTrip(b.source)) })),
      };
    });
    record("e1-markdown", report);
    expect(report.some((r) => r.changedByTiptapAlone > 0)).toBe(true);
  });

  it.each(fixtures)("keeps the meaning of %s through the gated import and export", (_n, md) => {
    expect(meaning(exportMarkdown(importMarkdown(md)))).toBe(meaning(md));
  });

  it.each(fixtures)("reaches a fixed point after one export of %s", (_n, md) => {
    const once = exportMarkdown(importMarkdown(md));
    expect(exportMarkdown(importMarkdown(once))).toBe(once);
  });

  it.each(fixtures)("limits the diff to the edited block in %s", (_n, md) => {
    const added = "A new closing paragraph.\n";
    const next = exportMarkdown(importMarkdown(md)) + "\n" + added;
    const result = stabilise(md, next);
    expect(meaning(result)).toBe(meaning(next));
    const sources = new Set(splitBlocks(result).map((b) => b.source));
    const lost = splitBlocks(md).filter((b) => !sources.has(b.source));
    expect(lost).toEqual([]);
  });

  const pool = fixtures.flatMap(([, md]) => splitBlocks(md)).filter((b) => b.type !== "yaml").map((b) => b.source);
  const broken = (sources: string[]) => {
    const md = sources.join("\n\n") + "\n";
    return meaning(exportMarkdown(importMarkdown(md))) !== meaning(md);
  };

  it("keeps meaning for every ordered pair of blocks", () => {
    expect(pool.flatMap((a) => pool.filter((b) => broken([a, b])).map((b) => [a, b]))).toEqual([]);
  });

  it("keeps meaning for 300 random six-block pages", () => {
    const next = random(42);
    const pages = Array.from({ length: 300 }, () =>
      Array.from({ length: 6 }, () => pool[Math.floor(next() * pool.length)]!));
    expect(pages.filter(broken).slice(0, 3)).toEqual([]);
  });
});

const safe = (f: () => string) => { try { return f(); } catch (e) { return `THROWS ${String(e)}`; } };

function random(seed: number) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
