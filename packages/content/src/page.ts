import { getSchema } from "@tiptap/core";
import { prosemirrorJSONToYXmlFragment, yXmlFragmentToProsemirrorJSON } from "@tiptap/y-tiptap";
import type { RootContent } from "mdast";
import * as Y from "yjs";
import { isOneOf, PAGE_COLORS, type PageColor } from "./colors.ts";
import { blockToJson, jsonToMarkdown, parse, type JsonNode } from "./markdown.ts";
import { readVisual, visualToMarkdown } from "./model.ts";
import { schemaExtensions } from "./schema.ts";
import { patchVisual, readVisualData, type VisualData } from "./visuals.ts";

export type PageContent = { nodes: JsonNode[]; visuals: Record<string, VisualData>; warnings: string[]; color?: PageColor };

const FRAGMENT = "default";
let schema: ReturnType<typeof getSchema> | undefined;
const editorSchema = () => (schema ??= getSchema(schemaExtensions()));

export const readDoc = (doc: Y.Doc): PageContent => {
  const nodes: JsonNode[] = (yXmlFragmentToProsemirrorJSON(doc.getXmlFragment(FRAGMENT)).content ?? []) as JsonNode[];
  const ids = JSON.stringify(nodes).matchAll(/"type":"visual","attrs":\{"id":"([^"]+)"/g);
  const visuals = Object.fromEntries([...ids].flatMap(([, id]) => { const v = readVisualData(doc, id!); return v ? [[id!, v]] : []; }));
  const color = doc.getMap("page").get("color");
  return { nodes, visuals, warnings: [], ...(isOneOf(PAGE_COLORS, color) ? { color } : {}) };
};

export const writeDoc = ({ nodes, visuals, color }: PageContent): Y.Doc => {
  const doc = new Y.Doc();
  if (color) doc.getMap("page").set("color", color);
  const content = nodes.length ? nodes : [{ type: "paragraph" }];
  prosemirrorJSONToYXmlFragment(editorSchema(), { type: "doc", content }, doc.getXmlFragment(FRAGMENT));
  Object.values(visuals).forEach((v) => patchVisual(doc, v.id, v));
  return doc;
};

const isEmpty = (n: JsonNode) => n.type === "paragraph" && !n.content?.length;
const trimmed = (nodes: JsonNode[]) => {
  let [from, to] = [0, nodes.length];
  while (from < to && isEmpty(nodes[from]!)) from++;
  while (to > from && isEmpty(nodes[to - 1]!)) to--;
  return nodes.slice(from, to).filter((n) => !isEmpty(n));
};

export const rawNode = (source: string): JsonNode => ({ type: "raw", content: [{ type: "text", text: source }] });
const source = (n: JsonNode) => n.content?.map((c) => c.text ?? "").join("") ?? "";

// One Markdown string for one editor node. Raw and visual blocks are written as they are.
export const nodeToMarkdown = (node: JsonNode, visuals: PageContent["visuals"]): string => {
  if (node.type === "raw") return source(node);
  if (node.type !== "visual") return jsonToMarkdown([node]);
  const v = visuals[String(node.attrs?.id)];
  if (!v) return `<!-- inksync:missing ${node.attrs?.id} -->`;
  if (v.opaque !== undefined) return [`<!-- inksync:begin ${v.id} -->`, "", `[Editable definition](../visuals/${v.id}.json)`, "", `<!-- inksync:end ${v.id} -->`].join("\n");
  const { svg, ...definition } = v;
  return visualToMarkdown({ ...definition, ...(svg ? { fallback: `assets/${v.id}.svg` } : {}) } as never);
};

// Two lists of one kind side by side would read back as a single list, so the second takes the other marker.
const OTHER: [RegExp, string][] = [[/^-(?= |$)/gm, "*"], [/^(\d+)\.(?= |$)/gm, "$1)"]];
const joined = (blocks: string[]) => blocks.reduce<string[]>((out, block) => {
  const marker = (s: string) => /^(?:[-*]|\d+[.)])(?=\s|$)/.exec(s)?.[0].at(-1);
  const clash = marker(block) !== undefined && marker(block) === marker(out.at(-1) ?? "");
  out.push(clash ? OTHER.reduce((s, [from, to]) => s.replace(from, to), block) : block === "---" && !out.length ? "***" : block);
  return out;
}, []).join("\n\n");

export const toMarkdown = ({ nodes, visuals }: PageContent): string => {
  const blocks = trimmed(nodes).map((n) => nodeToMarkdown(n, visuals));
  return blocks.length ? joined(blocks) + "\n" : "";
};

const needsWholeDocument = (node: unknown) => /"type":"(definition|footnoteDefinition|footnoteReference|linkReference|imageReference)"/.test(JSON.stringify(node));
const BEGIN = /^<!-- inksync:begin ([A-Za-z0-9][A-Za-z0-9_-]{0,63}) -->$/;

// `definitions` holds the parsed contents of visuals/<id>.json. Nothing is dropped: what cannot be read is kept as source.
export const fromMarkdown = (md: string, definitions: Record<string, unknown>, newId: () => string): PageContent => {
  const tree = parse(md).children;
  const out: PageContent = { nodes: [], visuals: {}, warnings: [] };
  const slice = (from: RootContent, to = from) => md.slice(from.position!.start.offset, to.position!.end.offset);
  const add = (v: VisualData) => { out.visuals[v.id] = v; out.nodes.push({ type: "visual", attrs: { id: v.id, kind: v.type } }); };
  const typed = (type: "mermaid" | "equation", payload: Record<string, unknown>) => add({ schema_version: 2, id: newId(), type, caption: "", plain: true, payload });

  for (let i = 0; i < tree.length; i++) {
    const node = tree[i]!;
    const marker = node.type === "html" ? BEGIN.exec(node.value) : null;
    const end = marker ? tree.findIndex((n, k) => k > i && n.type === "html" && n.value === `<!-- inksync:end ${marker[1]} -->`) : -1;
    if (marker && end > 0) {
      const [id, inner] = [marker[1]!, tree.slice(i + 1, end)];
      const raw = definitions[id];
      const read = raw === undefined ? null : readVisual(raw, id);
      if (!read) {
        out.warnings.push(`The definition of ${id} is missing. Its block is kept as source.`);
        out.nodes.push(rawNode(slice(node, tree[end]!)));
      } else if (read.kind === "opaque") {
        out.warnings.push(`${id} was made by a newer or different version. It is kept unchanged.`);
        add({ schema_version: 2, id, type: "unknown", caption: "", payload: {}, opaque: read.raw });
      } else {
        const v = { ...(read.visual as unknown as VisualData), id };
        const fence = inner.find((n) => (v.type === "mermaid" && n.type === "code") || (v.type === "equation" && n.type === "math")) as { value: string } | undefined;
        if (fence) v.payload = { ...v.payload, [v.type === "mermaid" ? "source" : "latex"]: fence.value };
        delete (v as Record<string, unknown>).fallback;
        add(v);
      }
      i = end;
    } else if (node.type === "code" && node.lang === "mermaid") typed("mermaid", { source: node.value });
    else if (node.type === "math") typed("equation", { latex: node.value });
    else {
      const json = needsWholeDocument(node) ? null : blockToJson(slice(node));
      out.nodes.push(json ?? rawNode(slice(node)));
    }
  }
  return out;
};
