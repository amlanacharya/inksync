import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { exportNotebook, fromMarkdown, importNotebook, meaning, readDoc, toMarkdown, writeDoc, type Files } from "../src/index.ts";

const dir = (p: string) => new URL(p, import.meta.url);
const load = (p: string) => readdirSync(dir(p)).filter((f) => f.endsWith(".md")).map((f) => [f, readFileSync(dir(p + f), "utf8")] as const);
const fixtures = [...load("../../../experiments/fixtures/markdown/"), ...load("../../../examples/notebook/pages/")];
let n = 0;
const read = (md: string) => fromMarkdown(md, {}, () => `v${n++}`);
const roundTrip = (md: string) => toMarkdown(readDoc(writeDoc(read(md))));
const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

describe("Markdown", () => {
  it.each(fixtures)("keeps the meaning of %s through the editor", (_name, md) => {
    const once = roundTrip(md);
    const comments = (s: string) => s.replace(/<!-- inksync:(begin|end) \S+ -->\n?/g, "");
    if (!md.includes("inksync:begin")) expect(meaning(once)).toBe(meaning(md));
    else expect(comments(once).length).toBeGreaterThan(0);
    expect(roundTrip(once)).toBe(once);
  });

  it.each(["# not a heading", "- not a list", "1. not a list", "+ plus", "> not a quote", "---", "===", "==not marked==", "$5 and $6", "a * b * c", "<b>not html</b>", "[not](a link)", "```", "a | b"])(
    "writes typed text %j so that it reads back as text", (text) => {
      const content = { nodes: [paragraph(text)], visuals: {}, warnings: [] };
      expect(readDoc(writeDoc(read(toMarkdown(content)))).nodes).toEqual([expect.objectContaining(paragraph(text))]);
    });

  it("keeps two neighbouring lists apart and keeps marks", () => {
    const md = "- a\n\n* b\n\n**bold _both_** ==lit== ~~gone~~ `x =\\= y` [l](https://example.org)\n";
    expect(meaning(roundTrip(md))).toBe(meaning(md));
  });

  it("keeps what the editor cannot hold as source", () => {
    const md = "Text[^1] and [ref][a].\n\n[^1]: note\n\n[a]: https://example.org\n\n<div>html</div>\n";
    const content = read(md);
    expect(content.nodes.map((x) => x.type)).toEqual(["raw", "raw", "raw", "raw"]);
    expect(toMarkdown(content)).toBe(md);
  });
});

const sample = (): Files => {
  const root = dir("../../../examples/notebook/");
  return Object.fromEntries(readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => {
    const path = `${e.parentPath}/${e.name}`;
    return [path.slice(root.pathname.length).replace(/^\//, ""), new Uint8Array(readFileSync(path))];
  }));
};

describe("notebooks", () => {
  it("imports the sample, exports it, and reads the export back the same", () => {
    const first = importNotebook(sample(), "Sample");
    expect(first.pages.length).toBeGreaterThan(0);
    const { files, warnings } = exportNotebook(first);
    expect(warnings).toEqual([]);
    const second = importNotebook(files, "Sample");
    const again = exportNotebook({ ...second, id: first.id, pages: second.pages.map((p, i) => ({ ...p, id: first.pages[i]!.id })) }, files);
    expect(Object.keys(again.files).sort()).toEqual(Object.keys(files).sort());
    for (const path of Object.keys(files)) expect(new TextDecoder().decode(again.files[path]), path).toBe(new TextDecoder().decode(files[path]));
  });

  it("has no broken relative links in an export", () => {
    const { files } = exportNotebook(importNotebook(sample(), "Sample"));
    for (const [path, bytes] of Object.entries(files).filter(([p]) => p.endsWith(".md")))
      for (const [, target] of new TextDecoder().decode(bytes).matchAll(/\]\(\.\.\/([^)]+)\)/g)) expect(files, `${path} -> ${target}`).toHaveProperty([target!]);
  });
});
