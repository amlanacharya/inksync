// @vitest-environment jsdom
import { Editor, Node } from "@tiptap/core";
import Collaboration from "@tiptap/extension-collaboration";
import StarterKit from "@tiptap/starter-kit";
import { afterAll, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { record } from "../src/record.ts";
import { ink, parameters, sync, type Conflict, type Stroke } from "../src/visual.ts";

const report: Record<string, unknown> = {};
afterAll(() => record("e3-visual-blocks", report));

const pair = () => {
  const [a, b] = [new Y.Doc(), new Y.Doc()];
  return { a, b, sync: () => sync(a, b) };
};
const block = (name: string) => Node.create({
  name, group: "block", atom: true,
  addAttributes: () => ({ id: { default: null }, kind: { default: null } }),
  parseHTML: () => [{ tag: `div[data-${name}]` }],
  renderHTML: ({ HTMLAttributes }) => ["div", { ...HTMLAttributes, [`data-${name}`]: "" }],
});
const editor = (document: Y.Doc, nodes: Node[]) => new Editor({
  element: globalThis.document.createElement("div"),
  extensions: [StarterKit.configure({ undoRedo: false }), Collaboration.configure({ document }), ...nodes],
});
const settle = () => new Promise((r) => setTimeout(r, 30));

describe("E3 schema safety", () => {
  it("shows that a client without a node type deletes that block for everyone", async () => {
    const { a, b, sync: exchange } = pair();
    const current = editor(a, [block("plot")]);
    current.commands.setContent([
      { type: "paragraph", content: [{ type: "text", text: "before" }] },
      { type: "plot", attrs: { id: "loss" } },
    ]);
    exchange();
    const outdated = editor(b, []);
    await settle();
    outdated.commands.insertContentAt(1, "x");
    await settle();
    exchange();
    const survived = a.getXmlFragment("default").toString().includes("plot");
    report.outdatedClient = { perTypeNodeSurvives: survived };
    expect(survived).toBe(false);
  });

  it("keeps the block when every visual uses one generic node and an unknown kind arrives", async () => {
    const { a, b, sync: exchange } = pair();
    const current = editor(a, [block("visual")]);
    current.commands.setContent([
      { type: "paragraph", content: [{ type: "text", text: "before" }] },
      { type: "visual", attrs: { id: "x1", kind: "kind-from-the-future" } },
    ]);
    exchange();
    const older = editor(b, [block("visual")]);
    await settle();
    older.commands.insertContentAt(1, "x");
    await settle();
    exchange();
    const xml = a.getXmlFragment("default").toString();
    report.genericNode = { survives: xml.includes("kind-from-the-future") };
    expect(xml).toContain("kind-from-the-future");
    expect(xml).toContain("xbefore");
  });
});

describe("E3 concurrent visual edits", () => {
  it("loses one edit with whole-object writes and keeps both with property writes", () => {
    const whole = pair();
    whole.a.getMap("shapes").set("s1", { x: 0, label: "Query" });
    whole.sync();
    whole.a.getMap("shapes").set("s1", { x: 50, label: "Query" });
    whole.b.getMap("shapes").set("s1", { x: 0, label: "Search" });
    whole.sync();
    const result = whole.a.getMap("shapes").get("s1");
    expect(result).not.toEqual({ x: 50, label: "Search" });

    const fields = pair();
    fields.a.getMap<Y.Map<unknown>>("shapes").set("s1", new Y.Map(Object.entries({ x: 0, label: "Query" })));
    fields.sync();
    fields.a.getMap<Y.Map<unknown>>("shapes").get("s1")!.set("x", 50);
    fields.b.getMap<Y.Map<unknown>>("shapes").get("s1")!.set("label", "Search");
    fields.sync();
    const merged = fields.a.getMap<Y.Map<unknown>>("shapes").get("s1")!.toJSON();
    report.shapes = { wholeObject: result, perProperty: merged };
    expect(merged).toEqual({ x: 50, label: "Search" });
  });

  it("reports both values when two people change the same parameter", () => {
    const p = pair();
    const conflicts: Conflict[] = [];
    const [a, b] = [p.a, p.b].map((d) => parameters(d.getMap("params"), (c) => conflicts.push(c)));
    a!.set("a", 1);
    p.sync();
    a!.set("a", 2);
    p.sync();
    expect(conflicts).toEqual([]);
    a!.set("a", 3);
    b!.set("a", 4);
    p.sync();
    expect(a!.get("a")).toBe(b!.get("a"));
    expect(conflicts).toHaveLength(1);
    expect([conflicts[0]!.kept, conflicts[0]!.replaced].sort()).toEqual([3, 4]);
    report.sameParameter = conflicts;
  });

  it("keeps every surviving stroke through concurrent draw, erase, duplicate delivery and undo", () => {
    const p = pair();
    const [ann, bob] = [ink(p.a), ink(p.b)];
    const stroke = (id: string, author: string): Stroke => ({ id, author, points: [[0, 0, 0.5, 0], [5, 5, 0.7, 8]] });
    const undoAnn = new Y.UndoManager([ann.strokes, ann.erased], { trackedOrigins: new Set(["ann"]), captureTimeout: 0 });
    ann.draw(stroke("a1", "ann"), "ann");
    p.sync();
    bob.draw(stroke("b1", "bob"), "bob");
    ann.erase("a1", "ann");
    p.sync();
    p.sync();
    const ids = (i: typeof ann) => i.visible().map((s) => s.id);
    expect(ids(ann)).toEqual(["b1"]);
    expect(ids(bob)).toEqual(["b1"]);
    undoAnn.undo();
    expect(ids(ann).sort()).toEqual(["a1", "b1"]);
    undoAnn.undo();
    p.sync();
    expect(ids(ann)).toEqual(["b1"]);
    expect(ids(bob)).toEqual(["b1"]);
  });

  it("measures stored size for a page of handwriting", () => {
    const doc = new Y.Doc();
    const pad = ink(doc);
    const points = (n: number) => Array.from({ length: n }, (_, i): [number, number, number, number] =>
      [Math.round(100 + 40 * Math.sin(i / 5)), 200 + i, Math.round(50 + 40 * Math.cos(i / 9)) / 100, i * 8]);
    for (let i = 0; i < 500; i++) pad.draw({ id: `s${i}`, author: "ann", points: points(60) }, "ann");
    report.handwriting = { strokes: 500, points: 30_000, yjsBytes: Y.encodeStateAsUpdate(doc).length, jsonBytes: JSON.stringify(pad.visible()).length };
    expect(pad.visible()).toHaveLength(500);
  });
});
