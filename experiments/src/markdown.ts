import { MarkdownManager } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import Highlight from "@tiptap/extension-highlight";
import { TableKit } from "@tiptap/extension-table";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { BlockMath, InlineMath } from "@tiptap/extension-mathematics";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkFrontmatter from "remark-frontmatter";
import type { Node, Parent, Root } from "mdast";

export type SourceBlock = { type: string; source: string; key: string };
export type JsonNode = { type?: string; attrs?: Record<string, unknown>; content?: JsonNode[]; text?: string };
export type ImportedBlock =
  | { kind: "native"; nodes: JsonNode[]; source: string }
  | { kind: "raw"; source: string; reason: "lossy" | "unparsed" };

const processor = unified().use(remarkParse).use(remarkFrontmatter).use(remarkGfm).use(remarkMath);

export const extensions = [
  StarterKit, Image, Highlight, TableKit, TaskList,
  TaskItem.configure({ nested: true }), BlockMath, InlineMath,
];

const manager = () => new MarkdownManager({ extensions });

// Meaning of a node without positions or presentation-only fields. Adjacent text is merged.
const canonical = (node: Node): unknown => {
  const { position: _p, children, data: _d, ...rest } = node as Parent & { data?: unknown };
  if (!children) return rest;
  const merged = children.reduce<Node[]>((out, child) => {
    const last = out.at(-1);
    if (child.type === "text" && last?.type === "text") {
      out[out.length - 1] = { ...last, value: (last as { value: string } & Node).value + child.value } as Node;
      return out;
    }
    return [...out, child];
  }, []);
  return { ...rest, children: merged.map(canonical) };
};

export const parse = (md: string): Root => processor.parse(md);
export const meaning = (md: string): string => JSON.stringify(canonical(parse(md)));

export const splitBlocks = (md: string): SourceBlock[] =>
  parse(md).children.map((node) => ({
    type: node.type,
    source: md.slice(node.position!.start.offset, node.position!.end.offset),
    key: JSON.stringify(canonical(node)),
  }));

export const tiptapRoundTrip = (md: string): string => {
  const m = manager();
  return m.serialize(m.parse(md));
};

const referencesDocument = (key: string) =>
  /"type":"(definition|footnoteDefinition|footnoteReference|linkReference|imageReference)"/.test(key);

// A block becomes rich text only when the editor proves it can write it back with the same meaning.
// Everything else stays as its own source text.
export const importMarkdown = (md: string): ImportedBlock[] => {
  const m = manager();
  return splitBlocks(md).map(({ source, key }) => {
    if (referencesDocument(key)) return { kind: "raw", source, reason: "lossy" };
    try {
      const doc = m.parse(source) as JsonNode;
      return meaning(m.serialize(doc)) === meaning(source)
        ? { kind: "native", nodes: doc.content ?? [], source }
        : { kind: "raw", source, reason: "lossy" };
    } catch {
      return { kind: "raw", source, reason: "unparsed" };
    }
  });
};

// Two neighbouring lists with the same marker parse as one list, so the second one gets the other marker.
const listMarker = (source: string) => /^(?:[-*+]|\d+[.)])(?=\s|$)/.exec(source)?.[0]?.at(-1);
const switchMarker = (source: string) =>
  source
    .replace(/^[-+](?=\s|$)/gm, "\u0000").replace(/^\*(?=\s|$)/gm, "-").replaceAll("\u0000", "*")
    .replace(/^(\d+)([.)])(?=\s|$)/gm, (_m, n: string, d: string) => n + (d === "." ? ")" : "."));

const joinBlocks = (sources: string[]): string =>
  sources
    .map((s) => s.trimEnd())
    .reduce<string[]>((out, source) => {
      const marker = listMarker(source);
      const clash = marker !== undefined && out.length > 0 && listMarker(out.at(-1)!) === marker;
      // A rule written as --- on the first line would be read back as front matter.
      const leadingRule = out.length === 0 && source === "---";
      return [...out, leadingRule ? "***" : clash ? switchMarker(source) : source];
    }, [])
    .join("\n\n") + "\n";

export const exportMarkdown = (blocks: ImportedBlock[]): string => {
  const m = manager();
  return joinBlocks(blocks.map((b) => (b.kind === "raw" ? b.source : m.serialize({ type: "doc", content: b.nodes }))));
};

// Reuse the committed bytes of every block whose meaning did not change, so Git diffs show only real edits.
export const stabilise = (previous: string, next: string): string => {
  const before = splitBlocks(previous);
  const used = new Set<number>();
  const lines = splitBlocks(next).map((block) => {
    const i = before.findIndex((b, n) => !used.has(n) && b.key === block.key);
    if (i < 0) return block.source;
    used.add(i);
    return before[i]!.source;
  });
  const candidate = lines.join("\n\n") + "\n";
  return meaning(candidate) === meaning(next) ? candidate : next;
};
