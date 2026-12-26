import { describe, expect, it } from "vitest";
import { interpret } from "../src/commands.ts";
import { compile, sample } from "../src/math.ts";

describe("E5 safe expressions", () => {
  it("evaluates the T03 example and agrees with the plotted sample", () => {
    const f = compile("a*(x-b)^2", ["a", "b", "x"]);
    if (!f.ok) throw new Error(f.error);
    expect(f.evaluate({ a: 2, b: 1, x: 3 })).toBe(8);
    expect(sample(f.evaluate, { a: 2, b: 1 }, [-1, 3], 5).at(-1)).toEqual([3, 8]);
  });

  it("marks points outside the domain as gaps", () => {
    const f = compile("sqrt(x) + 1/x", ["x"]);
    if (!f.ok) throw new Error(f.error);
    expect(sample(f.evaluate, {}, [-1, 1], 3).map((p) => p[1])).toEqual([null, null, 2]);
  });

  it.each([
    "import({a:1})", "f(x)=x", "a=1", "createUnit(\"x\")", "x.constructor", "cos.constructor(\"return process\")()",
    "[1,2,3]", "\"text\"", "range(1,1e9)", "x!", "10^10!", "parse(\"1\")", "evaluate(\"1\")", "x; x", "x > 1 ? 1 : 2",
    "a*(x-", "", "q + 1", "constructor", "toString", "__proto__", "(".repeat(400), "1+".repeat(240) + "1", "x".repeat(600),
  ])("refuses %s", (source) => {
    expect(compile(source, ["a", "b", "x"]).ok).toBe(false);
  });
});

describe("E5 voice commands", () => {
  it.each([
    ["New heading: Gradient descent", { name: "insert_heading", text: "Gradient descent" }],
    ["Insert equation: y equals x squared", { name: "insert_equation", latex: "y=x^2" }],
    ["Insert graph: y equals x squared.", { name: "insert_graph", expression: "x^2" }],
    ["insert graph y equals two times x plus three", { name: "insert_graph", expression: "2*x+3" }],
    ["New page: Transformers", { name: "new_page", title: "Transformers" }],
    ["Insert Mermaid", { name: "insert_mermaid" }],
    ["Undo.", { name: "undo" }],
  ])("previews %s and keeps it literal in dictation", (said, command) => {
    expect(interpret("command", said)).toEqual({ kind: "preview", command });
    expect(interpret("dictation", said)).toEqual({ kind: "text", text: said });
  });

  it.each([
    "Delete notebook", "Share with everyone", "Undo everything and delete the page", "Please make a heading",
    "Insert graph: the loss going down", "Insert equation: the usual one", "New heading", "",
  ])("only offers choices for %s", (said) => {
    expect(interpret("command", said).kind).toBe("choose");
  });
});
