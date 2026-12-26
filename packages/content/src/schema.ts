import { Mark, Node, type Extensions } from "@tiptap/core";
import { Highlight } from "@tiptap/extension-highlight";
import { Image } from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { InlineMath } from "@tiptap/extension-mathematics";
import { TableKit } from "@tiptap/extension-table";
import { StarterKit } from "@tiptap/starter-kit";
import { HIGHLIGHT_COLORS, isOneOf, TEXT_COLORS } from "./colors.ts";

// Markdown that the editor cannot write back faithfully is kept as its own source text.
export const Raw = Node.create({
  name: "raw", group: "block", content: "text*", marks: "", code: true, defining: true,
  parseHTML: () => [{ tag: "pre[data-raw]", preserveWhitespace: "full" }],
  renderHTML: () => ["pre", { "data-raw": "", "aria-label": "Markdown source" }, ["code", 0]],
});

const colorName = (names: readonly string[]) => ({
  default: null,
  parseHTML: (e: HTMLElement) => { const name = e.getAttribute("data-color"); return isOneOf(names, name) ? name : null; },
  renderHTML: (a: Record<string, unknown>) => (a.color ? { "data-color": a.color } : {}),
});

const ColorHighlight = Highlight.extend({ addAttributes: () => ({ color: colorName(HIGHLIGHT_COLORS) }) });

export const TextColor = Mark.create({
  name: "textColor",
  addAttributes: () => ({ color: colorName(TEXT_COLORS) }),
  parseHTML: () => [{ tag: "span[data-color]", getAttrs: (e) => isOneOf(TEXT_COLORS, e.getAttribute("data-color")) && null }],
  renderHTML: ({ HTMLAttributes }) => ["span", HTMLAttributes, 0],
});

// Only the id and kind live in the text. The definition lives beside it in the page document, see visuals.ts.
export const Visual = Node.create({
  name: "visual", group: "block", atom: true,
  addAttributes: () => ({
    id: { default: null, parseHTML: (e) => e.getAttribute("data-visual"), renderHTML: (a) => ({ "data-visual": a.id }) },
    kind: { default: null, parseHTML: (e) => e.getAttribute("data-kind"), renderHTML: (a) => ({ "data-kind": a.kind }) },
  }),
  parseHTML: () => [{ tag: "div[data-visual]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", HTMLAttributes],
});

export type SchemaOptions = { visual?: typeof Visual; image?: typeof Image; inlineMath?: typeof InlineMath; checkboxLabel?: (text: string) => string };

// The same node types in the browser and on the server. Adding one here means raising EDITOR_SCHEMA in @inksync/shared.
export const schemaExtensions = ({ visual = Visual, image = Image, inlineMath = InlineMath, checkboxLabel }: SchemaOptions = {}): Extensions => [
  StarterKit.configure({ undoRedo: false, heading: { levels: [1, 2, 3, 4, 5, 6] }, underline: false, link: { openOnClick: false, protocols: ["http", "https", "mailto"] } }),
  ColorHighlight, TextColor, TaskList,
  TaskItem.configure({ nested: true, ...(checkboxLabel ? { a11y: { checkboxLabel: (node) => checkboxLabel(node.textContent) } } : {}) }),
  TableKit.configure({ table: { resizable: false } }),
  image.configure({ inline: true, allowBase64: false }), inlineMath, Raw, visual,
];
