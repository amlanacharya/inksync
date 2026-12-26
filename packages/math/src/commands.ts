import { compile } from "./index.ts";

export type Command =
  | { name: "insert_heading"; text: string } | { name: "new_page"; title: string }
  | { name: "insert_equation"; latex: string } | { name: "insert_graph"; expression: string }
  | { name: "insert_mermaid" } | { name: "undo" };
export type Interpretation =
  | { kind: "text"; text: string }
  | { kind: "preview"; command: Command }
  | { kind: "choose"; transcript: string; reason: "not_a_command" | "unsupported_math" };

const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const PHRASES: [RegExp, string][] = [
  [/\bto the power(?: of)?\b/g, "^"], [/\b(?:is )?equals?(?: to)?\b/g, "="], [/\bdivided by\b/g, "/"],
  [/\bmultiplied by\b|\btimes\b/g, "*"], [/\bplus\b/g, "+"], [/\bminus\b/g, "-"], [/\bsquared\b/g, "^2"], [/\bcubed\b/g, "^3"],
  [/\bopen (?:bracket|parenthesis)\b/g, "("], [/\bclose (?:bracket|parenthesis)\b/g, ")"],
  [/\bsquare root of ([a-z]|\d+)\b/g, "sqrt($1)"], [/\b(sine|cosine) of ([a-z]|\d+)\b/g, "$1($2)"],
];

// Returns null rather than guessing when any word is left over.
export const spokenMath = (spoken: string): string | null => {
  const text = PHRASES.reduce((s, [from, to]) => s.replace(from, to), spoken.toLowerCase())
    .replace(/\bcosine\(/g, "cos(").replace(/\bsine\(/g, "sin(")
    .replace(/\b[a-z]+\b/g, (w) => (NUMBERS.includes(w) ? String(NUMBERS.indexOf(w)) : w))
    .replace(/\s+/g, "");
  const right = /^y=(.+)$/.exec(text)?.[1];
  return right !== undefined && compile(right, [..."abcdkmnx"]).ok ? text : null;
};

const RULES: [RegExp, (rest: string) => Command | null][] = [
  [/^new heading\b[\s:,.]*(.+)$/i, (text) => ({ name: "insert_heading", text })],
  [/^new page\b[\s:,.]*(.+)$/i, (title) => ({ name: "new_page", title })],
  [/^insert equation\b[\s:,.]*(.+)$/i, (rest) => { const m = spokenMath(rest); return m === null ? null : { name: "insert_equation", latex: m }; }],
  [/^insert graph\b[\s:,.]*(.+)$/i, (rest) => { const m = spokenMath(rest); return m === null ? null : { name: "insert_graph", expression: m.slice(2) }; }],
  [/^insert mermaid()$/i, () => ({ name: "insert_mermaid" })],
  [/^undo()$/i, () => ({ name: "undo" })],
];

// Dictation is always literal. Command mode only ever proposes: nothing is carried out here.
export const interpret = (mode: "dictation" | "command", transcript: string): Interpretation => {
  if (mode === "dictation") return { kind: "text", text: transcript };
  const said = transcript.trim().replace(/[.!?]+$/, "");
  for (const [pattern, build] of RULES) {
    const match = pattern.exec(said);
    if (!match) continue;
    const command = build(match[1]!.trim());
    return command ? { kind: "preview", command } : { kind: "choose", transcript, reason: "unsupported_math" };
  }
  return { kind: "choose", transcript, reason: "not_a_command" };
};
