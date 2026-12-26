// @vitest-environment jsdom
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { jsonSchemas, Notebook, readVisual, RelativePath, upgradeNotebook, visualIds, visualToMarkdown } from "../src/content-model.ts";
import { exportMarkdown, importMarkdown, meaning } from "../src/markdown.ts";

const root = "../examples/notebook";
const json = (path: string) => JSON.parse(readFileSync(join(root, path), "utf8"));

describe("E9 content model", () => {
  it("upgrades the example notebook without losing a field", () => {
    const next = upgradeNotebook(json("notebook.json"), (p) => /^# (.+)$/m.exec(readFileSync(join(root, p), "utf8"))![1]!);
    expect(next).toEqual({
      schema_version: 2, id: "demo", title: "AI Engineering", paper: "ruled",
      pages: [{ id: "gradient", title: "Gradient descent", path: "pages/gradient.md" }, { id: "imported", title: "Imported lecture notes", path: "pages/imported.md" }],
    });
    expect(upgradeNotebook(next, () => "")).toEqual(next);
    const plot = readVisual(json("visuals/loss.json"), "loss");
    expect(plot).toMatchObject({ kind: "known", visual: { id: "loss", payload: { expressions: ["a*(x-b)^2"], parameters: { a: 1, b: 2 }, domain: [-1, 5] } } });
    const ink = readVisual(json("visuals/handwriting.json"), "handwriting");
    expect(ink).toMatchObject({ kind: "known", visual: { payload: { transcription: "Move toward the minimum.", note: expect.any(String) } } });
  });

  it.each([
    ["unknown_type", { schema_version: 2, id: "q", type: "quantum_circuit", payload: { gates: [1] } }],
    ["newer_version", { schema_version: 9, id: "q", type: "chart", payload: {} }],
    ["invalid_payload", { schema_version: 2, id: "q", type: "function_plot", payload: { expressions: [] } }],
    ["invalid_envelope", "not an object"],
    ["unknown_type", { schema_version: 2, id: "q", type: "constructor", payload: {} }],
  ])("returns a whole opaque block for %s", (reason, raw) => {
    expect(readVisual(raw, "q")).toEqual({ kind: "opaque", raw, reason });
  });

  it("refuses paths that leave the notebook", () => {
    for (const p of ["../x", "/etc/passwd", "a/../../b", "a\\b", "C:/x", "https://x.example/a.png", "a//b"]) expect(RelativePath.safeParse(p).success, p).toBe(false);
    expect(Notebook.safeParse({ schema_version: 2, id: "n", title: "t", pages: [{ id: "p", title: "t", path: "../../x.md" }] }).success).toBe(false);
  });

  it("writes visuals that survive the Markdown gate and keep their ids", () => {
    const visuals = [
      { schema_version: 2, id: "wf", type: "mermaid", caption: "Flow", description: "Query to retrieve", fallback: "assets/wf.svg", payload: { source: "flowchart LR\n A --> B" } },
      { schema_version: 2, id: "eq", type: "equation", caption: "", payload: { latex: "\\nabla L = 0" } },
      { schema_version: 2, id: "pl", type: "function_plot", caption: "Loss [draft]", fallback: "assets/pl.svg", payload: {} },
    ];
    const md = visuals.map(visualToMarkdown).join("\n\n") + "\n";
    const out = exportMarkdown(importMarkdown(md));
    expect(meaning(out)).toBe(meaning(md));
    expect(visualIds(out)).toEqual(["wf", "eq", "pl"]);
  });

  it("has no broken relative link in the example", () => {
    for (const page of readdirSync(join(root, "pages")))
      for (const [, target] of readFileSync(join(root, "pages", page), "utf8").matchAll(/\]\((\.\.?\/[^)\s]+)/g))
        expect(existsSync(join(root, "pages", target!)), target).toBe(true);
  });

  it("matches the published JSON Schemas", () => {
    for (const [name, schema] of Object.entries(jsonSchemas()))
      expect(JSON.parse(readFileSync(`../docs/architecture/schemas/${name}.schema.json`, "utf8"))).toEqual(JSON.parse(JSON.stringify(schema)));
  });
});
