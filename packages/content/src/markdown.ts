import type { Nodes, PhrasingContent, Root, RootContent } from "mdast";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkParse from "remark-parse";
import remarkStringify from "remark-stringify";
import { unified } from "unified";
import { HIGHLIGHT_COLORS, isOneOf, TEXT_COLORS } from "./colors.ts";

// remark is the only Markdown parser and writer. The editor's JSON is converted to and from its syntax tree.
export type JsonMark = { type: string; attrs?: Record<string, unknown> };
export type JsonNode = { type?: string; attrs?: Record<string, unknown>; content?: JsonNode[]; text?: string; marks?: JsonMark[] };

const processor = unified().use(remarkParse).use(remarkFrontmatter).use(remarkGfm).use(remarkMath)
  .use(remarkStringify, { bullet: "-", emphasis: "_", rule: "-", fences: true });

export const parse = (md: string): Root => processor.parse(md) as Root;

// Meaning of a tree without positions. Adjacent text is merged and a soft line break reads as a space.
const canonical = (node: Nodes): unknown => {
  const { position: _p, data: _d, ...rest } = node as Nodes & { data?: unknown };
  if (node.type === "text") return { type: "text", value: node.value.replaceAll("\n", " ") };
  if (!("children" in rest)) return rest;
  const merged = (rest.children as Nodes[]).reduce<Nodes[]>((out, child) => {
    const last = out.at(-1);
    if (child.type === "text" && last?.type === "text") out[out.length - 1] = { ...last, value: last.value + child.value };
    else out.push(child);
    return out;
  }, []);
  return { ...rest, children: merged.map(canonical) };
};
export const meaning = (md: string): string => JSON.stringify(canonical(parse(md)));

class Unsupported extends Error {}

// A literal "==" is written as "=\=", so that it is not read back as a highlight. Code keeps its backslashes.
const EQUALS = "\uE000";
const protect = (md: string) => md.replaceAll("=\\=", `=${EQUALS}`);
const literal = (value: string) => value.replaceAll(EQUALS, "\\=");

const text = (value: string, marks: JsonMark[]): JsonNode => ({ type: "text", text: value, ...(marks.length ? { marks } : {}) });

// Coloured text and coloured highlights are written as these two inline tags. Any other HTML stays as source.
const OPEN = /^<(span|mark) data-color="([a-z]+)">$/;
const COLORED = { span: { type: "textColor", names: TEXT_COLORS as readonly string[] }, mark: { type: "highlight", names: HIGHLIGHT_COLORS as readonly string[] } };

// ==highlight== is not part of GFM, so it is found in the text around and between other inline nodes.
const inline = (nodes: PhrasingContent[], marks: JsonMark[]): JsonNode[] => {
  const out: JsonNode[] = [];
  let lit = false;
  const tags: { tag: string; mark: JsonMark }[] = [];
  const now = () => [...marks, ...(lit ? [{ type: "highlight" }] : []), ...tags.map((t) => t.mark)];
  const add = (type: string, child: PhrasingContent & { children: PhrasingContent[] }, attrs?: Record<string, unknown>) =>
    out.push(...inline(child.children, [...now(), { type, ...(attrs ? { attrs } : {}) }]));
  for (const node of nodes) {
    switch (node.type) {
      case "text":
        node.value.replaceAll("\n", " ").split("==").forEach((part, i) => { if (i) lit = !lit; if (part) out.push(text(part.replaceAll(EQUALS, "="), now())); });
        break;
      case "strong": add("bold", node); break;
      case "emphasis": add("italic", node); break;
      case "delete": add("strike", node); break;
      case "link": add("link", node, { href: node.url, ...(node.title ? { title: node.title } : {}) }); break;
      case "inlineCode": out.push(text(literal(node.value), [...now(), { type: "code" }])); break;
      case "inlineMath": out.push({ type: "inlineMath", attrs: { latex: node.value } }); break;
      case "image": out.push({ type: "image", attrs: { src: node.url, alt: node.alt ?? null, title: node.title ?? null } }); break;
      case "break": out.push({ type: "hardBreak" }); break;
      case "html": {
        const [, tag, color] = OPEN.exec(node.value) ?? [];
        const kind = tag ? COLORED[tag as keyof typeof COLORED] : undefined;
        if (kind && isOneOf(kind.names, color)) tags.push({ tag: tag!, mark: { type: kind.type, attrs: { color } } });
        else if (node.value === `</${tags.at(-1)?.tag}>`) tags.pop();
        else throw new Unsupported("html");
        break;
      }
      default: throw new Unsupported(node.type);
    }
  }
  if (tags.length) throw new Unsupported("unclosed tag");
  return out;
};

const paragraph = (content: JsonNode[]): JsonNode => ({ type: "paragraph", ...(content.length ? { content } : {}) });

const block = (node: RootContent): JsonNode => {
  switch (node.type) {
    case "paragraph": return paragraph(inline(node.children, []));
    case "heading": return { type: "heading", attrs: { level: node.depth }, content: inline(node.children, []) };
    case "thematicBreak": return { type: "horizontalRule" };
    case "blockquote": return { type: "blockquote", content: node.children.map(block) };
    case "code": return { type: "codeBlock", attrs: { language: node.lang ?? null }, ...(node.value ? { content: [{ type: "text", text: literal(node.value) }] } : {}) };
    case "list": {
      const tasks = node.children.filter((i) => typeof i.checked === "boolean").length;
      if (tasks && (tasks !== node.children.length || node.ordered)) throw new Unsupported("mixed list");
      const items = node.children.map((item) => {
        const content = item.children.map(block);
        if (content[0]?.type !== "paragraph") content.unshift(paragraph([]));
        return { type: tasks ? "taskItem" : "listItem", ...(tasks ? { attrs: { checked: item.checked } } : {}), content };
      });
      return node.ordered ? { type: "orderedList", attrs: { start: node.start ?? 1 }, content: items } : { type: tasks ? "taskList" : "bulletList", content: items };
    }
    case "table": {
      if (node.align?.some(Boolean)) throw new Unsupported("table alignment");
      return { type: "table", content: node.children.map((row, r) => ({ type: "tableRow", content: row.children.map((cell) => ({
        type: r ? "tableCell" : "tableHeader", content: [paragraph(inline(cell.children, []))] })) })) };
    }
    default: throw new Unsupported(node.type);
  }
};

// Returns null when the editor cannot hold this block without changing what it means.
export const blockToJson = (source: string): JsonNode | null => {
  try {
    const nodes = parse(protect(source)).children;
    if (nodes.length !== 1) return null;
    const json = block(nodes[0]!);
    return meaning(jsonToMarkdown([json])) === meaning(source) ? json : null;
  } catch (error) {
    if (error instanceof Unsupported) return null;
    throw error;
  }
};

const MARKS = ["link", "highlight", "textColor", "bold", "italic", "strike", "code"];

const sameMark = (mark: JsonMark) => (n: JsonNode) =>
  n.marks?.some((x) => x.type === mark.type && x.attrs?.href === mark.attrs?.href && (x.attrs?.color ?? null) === (mark.attrs?.color ?? null));

// Neighbouring runs that share a mark become one element. The mark that reaches furthest goes outermost, so that
// no mark inside it is skipped. Ties go by the order of MARKS, and code is always innermost.
const phrasing = (nodes: JsonNode[], applied: string[] = []): PhrasingContent[] => {
  const out: PhrasingContent[] = [];
  for (let i = 0; i < nodes.length;) {
    const node = nodes[i]!;
    let mark: JsonMark | undefined;
    let end = i + 1;
    for (const name of MARKS.filter((m) => !applied.includes(m) && (m !== "code" || !mark))) {
      const found = node.marks?.find((x) => x.type === name);
      if (!found) continue;
      let to = i + 1;
      while (to < nodes.length && sameMark(found)(nodes[to]!)) to++;
      if (!mark || to > end) [mark, end] = [found, to];
    }
    if (!mark) {
      if (node.type === "text") out.push({ type: "text", value: node.text!.replaceAll("==", `=${EQUALS}`) });
      else if (node.type === "hardBreak") out.push({ type: "break" });
      else if (node.type === "inlineMath") out.push({ type: "inlineMath", value: String(node.attrs!.latex) });
      else if (node.type === "image") out.push({ type: "image", url: String(node.attrs!.src), alt: (node.attrs!.alt as string) ?? "", title: (node.attrs!.title as string) ?? null });
      i++;
      continue;
    }
    const name = mark.type;
    const run = nodes.slice(i, end);
    const inner = () => phrasing(run, [...applied, name]);
    if (name === "code") out.push({ type: "inlineCode", value: run.map((n) => n.text).join("") });
    else if (name === "link") out.push({ type: "link", url: String(mark.attrs!.href), title: (mark.attrs!.title as string) ?? null, children: inner() });
    else if (name === "highlight" && !mark.attrs?.color) out.push({ type: "html", value: "==" }, ...inner(), { type: "html", value: "==" });
    else if (name === "highlight" || name === "textColor") {
      const tag = name === "highlight" ? "mark" : "span";
      out.push({ type: "html", value: `<${tag} data-color="${mark.attrs!.color}">` }, ...inner(), { type: "html", value: `</${tag}>` });
    }
    else out.push({ type: name === "bold" ? "strong" : name === "italic" ? "emphasis" : "delete", children: inner() });
    i = end;
  }
  return out;
};

const toBlock = (node: JsonNode): RootContent => {
  const children = node.content ?? [];
  switch (node.type) {
    case "paragraph": return { type: "paragraph", children: phrasing(children) };
    case "heading": return { type: "heading", depth: node.attrs!.level as 1, children: phrasing(children) };
    case "horizontalRule": return { type: "thematicBreak" };
    case "blockquote": return { type: "blockquote", children: children.map(toBlock) as never };
    case "codeBlock": return { type: "code", lang: (node.attrs?.language as string) ?? null, value: children.map((c) => c.text).join("") };
    case "bulletList": case "orderedList": case "taskList":
      return { type: "list", ordered: node.type === "orderedList", start: node.type === "orderedList" ? ((node.attrs?.start as number) ?? 1) : null, spread: false,
        children: children.map((item) => ({ type: "listItem", spread: false, checked: node.type === "taskList" ? Boolean(item.attrs?.checked) : null, children: (item.content ?? []).map(toBlock) as never })) };
    case "table":
      return { type: "table", children: children.map((row) => ({ type: "tableRow", children: (row.content ?? []).map((cell) => ({
        type: "tableCell", children: (cell.content ?? []).flatMap((p, i) => [...(i ? [{ type: "html" as const, value: "<br>" }] : []), ...phrasing(p.content ?? [])]) })) })) };
    default: throw new Error(`cannot write ${node.type} as Markdown`);
  }
};

export const jsonToMarkdown = (nodes: JsonNode[]): string =>
  processor.stringify({ type: "root", children: nodes.map(toBlock) }).replaceAll(EQUALS, "\\=").trimEnd();
