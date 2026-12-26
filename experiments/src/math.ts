import { parse, type MathNode } from "mathjs";

const FUNCTIONS = new Set(["sin", "cos", "tan", "asin", "acos", "atan", "sinh", "cosh", "tanh", "exp", "log", "log10", "log2", "sqrt", "abs", "sign", "floor", "ceil", "min", "max"]);
const OPERATORS = new Set(["add", "subtract", "multiply", "divide", "pow", "unaryMinus", "unaryPlus"]);
const CONSTANTS = { pi: Math.PI, e: Math.E };
const LIMIT = { length: 500, nodes: 200, samples: 5_000 };

export type Compiled = { ok: true; evaluate: (scope: Record<string, number>) => number } | { ok: false; error: string };

// Only plain real arithmetic gets through. Assignments, objects, strings, matrices and other functions are refused before anything runs.
export const compile = (source: string, names: string[]): Compiled => {
  if (source.length > LIMIT.length) return { ok: false, error: "expression_too_long" };
  try {
    const root = parse(source);
    let nodes = 0;
    const visit = (node: MathNode & Record<string, any>, isName = false): string | null => {
      if (++nodes > LIMIT.nodes) return "expression_too_complex";
      switch (node.type) {
        case "ConstantNode": return typeof node.value === "number" ? null : "unsupported_value";
        case "ParenthesisNode": return visit(node.content);
        case "SymbolNode": return isName || names.includes(node.name) || Object.hasOwn(CONSTANTS, node.name) ? null : `unknown_name:${node.name}`;
        case "OperatorNode": return OPERATORS.has(node.fn) ? first(node.args) : `unsupported_operator:${node.op}`;
        case "FunctionNode": return node.fn.type === "SymbolNode" && FUNCTIONS.has(node.fn.name) ? first(node.args) : "unsupported_function";
        default: return `unsupported_syntax:${node.type}`;
      }
    };
    const first = (args: MathNode[]) => args.reduce<string | null>((error, a) => error ?? visit(a), null);
    const error = visit(root);
    if (error) return { ok: false, error };
    const code = root.compile();
    return {
      ok: true,
      evaluate: (scope) => {
        const value: unknown = code.evaluate({ ...CONSTANTS, ...scope });
        return typeof value === "number" ? value : Number.NaN;
      },
    };
  } catch (error) {
    return { ok: false, error: `parse_error:${(error as Error).message}` };
  }
};

// Points outside the domain become null, which the plot draws as a gap.
export const sample = (f: (scope: Record<string, number>) => number, params: Record<string, number>, [from, to]: [number, number], count: number) =>
  Array.from({ length: Math.min(count, LIMIT.samples) }, (_, i, ) => {
    const x = from + ((to - from) * i) / (Math.min(count, LIMIT.samples) - 1);
    const y = f({ ...params, x });
    return [x, Number.isFinite(y) ? y : null] as const;
  });
