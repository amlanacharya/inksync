import { describe, expect, it } from "vitest";
import { blockToJson, exportNotebook, fromMarkdown, importNotebook, jsonToMarkdown, readDoc, toMarkdown, writeDoc } from "../src/index.ts";

const read = (md: string) => fromMarkdown(md, {}, () => "v1");

describe("colours", () => {
  it("keeps text and highlight colours through Markdown and the page document", () => {
    const md = [
      '## <span data-color="red">Areas of cooperation</span>',
      'A <span data-color="blue">**bold** and [linked](https://example.org)</span> word, ==yellow== and <mark data-color="green">green</mark>.',
      '- <mark data-color="pink">=\\=x</mark> in a list',
      '| <span data-color="purple">a</span> |\n| --- |\n| b |',
    ].join("\n\n") + "\n";
    const page = read(md);
    expect(page.nodes.map((n) => n.type)).toEqual(["heading", "paragraph", "bulletList", "table"]);
    const back = toMarkdown(readDoc(writeDoc(page)));
    expect(read(back).nodes).toEqual(page.nodes);
    expect(back).toContain('<mark data-color="green">green</mark>');
  });

  it("never drops a mark that starts partway through another", () => {
    const link = { type: "link", attrs: { href: "https://example.org" } };
    for (const outer of [{ type: "bold" }, { type: "italic" }, { type: "highlight" }, { type: "textColor", attrs: { color: "red" } }]) {
      const out = jsonToMarkdown([{ type: "paragraph", content: [{ type: "text", text: "see ", marks: [outer] }, { type: "text", text: "this", marks: [link, outer] }] }]);
      expect(out).toContain("[this](https://example.org)");
      expect(blockToJson(out)).not.toBeNull();
    }
  });

  it("keeps HTML it does not understand as source", () => {
    for (const md of ['<span style="color:red">a</span>', 'a <span data-color="neon">b</span>', 'a <span data-color="red">never closed', "a </mark> b"]) {
      const page = read(md);
      expect(page.nodes[0]!.type).toBe("raw");
      expect(toMarkdown(page)).toBe(`${md}\n`);
    }
  });

  it("carries the page colour in notebook.json and leaves tags out of titles", () => {
    const content = { ...read('# <span data-color="red">Boxed</span>\n'), color: "blue" as const };
    const { files, warnings } = exportNotebook({ id: "n", title: "N", pages: [{ id: "p", title: "Boxed", content }], assets: [] });
    expect(warnings).toEqual([]);
    expect(readDoc(writeDoc(importNotebook(files, "x").pages[0]!.content)).color).toBe("blue");
    delete files["notebook.json"];
    expect(importNotebook(files, "x").pages[0]!.title).toBe("Boxed");
  });
});
