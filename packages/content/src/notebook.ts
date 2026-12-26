import { createHash, randomUUID } from "node:crypto";
import { readVisual, upgradeNotebook } from "./model.ts";
import type { VisualData } from "./visuals.ts";
import { fromMarkdown, nodeToMarkdown, rawNode, toMarkdown, type PageContent } from "./page.ts";
import { parse } from "./markdown.ts";
import type { Nodes } from "mdast";
import { isOneOf, PAGE_COLORS } from "./colors.ts";

export type Files = Record<string, Uint8Array>;
export type NotebookContent = { id: string; title: string; pages: { id: string; title: string; content: PageContent }[]; assets: { path: string; bytes: Uint8Array }[] };

const encode = (text: string) => new TextEncoder().encode(text);
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
// Keys are sorted, so that the same content always produces the same bytes.
const sorted = (_key: string, value: unknown) => (value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value);
const json = (value: unknown) => encode(JSON.stringify(value, sorted, 2) + "\n");
const hash = (text: string) => createHash("sha256").update(text).digest("hex");

// Files carried beside the pages: pictures, and anything else a page links to.
export const ASSET_PATH = /^(assets|visuals)\/[\p{L}\p{N}_][\p{L}\p{M}\p{N}._ -]{0,100}\.(svg|png|jpe?g|gif|webp|json|mmd|txt|csv|pdf)$/iu;

const slug = (title: string, taken: Set<string>) => {
  const base = title.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60) || "page";
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base}-${n}`;
  taken.add(name);
  return name;
};

type Block = { id: string; type: string; sha256: string };

// Ids stay with unchanged text, or with the only changed block between two unchanged neighbours.
export const reidentify = (known: Block[], next: Omit<Block, "id">[], newId: (n: number) => string): Block[] => {
  const free = new Set(known.keys());
  const match = next.map((block) => {
    const i = known.findIndex((k, n) => free.has(n) && k.sha256 === block.sha256);
    if (i >= 0) free.delete(i);
    return i;
  });
  return next.map((block, n) => {
    const found = match[n]!;
    if (found >= 0) return { id: known[found]!.id, ...block };
    const previous = n === 0 ? -1 : match[n - 1]!;
    const following = n === next.length - 1 ? known.length : match[n + 1]!;
    const only = previous + 1;
    const certain = (n === 0 || previous >= 0) && following === only + 1 && free.has(only);
    if (certain) free.delete(only);
    return { id: certain ? known[only]!.id : newId(n), ...block };
  });
};

// Visual fallbacks must already be sanitised. Every page is read back before it is accepted; a difference is reported.
export const exportNotebook = (notebook: NotebookContent, previous: Files = {}): { files: Files; warnings: string[] } => {
  const files: Files = {};
  const warnings: string[] = [];
  const taken = new Set<string>();
  const pages = notebook.pages.map(({ id, title, content }) => {
    const name = slug(title, taken);
    const md = toMarkdown(content);
    const definitions: Record<string, unknown> = {};
    for (const { svg, ...v } of Object.values(content.visuals)) {
      const definition = v.opaque ?? { ...v, plain: undefined, ...(svg ? { fallback: `assets/${v.id}.svg` } : {}) };
      definitions[v.id] = definition;
      if (!v.plain || v.caption) files[`visuals/${v.id}.json`] = json(definition);
      if (svg) files[`assets/${v.id}.svg`] = encode(svg);
    }
    let made = 0;
    const back = fromMarkdown(md, definitions, () => `back-${made++}`);
    Object.values(back.visuals).forEach((v) => { const svg = content.visuals[v.id]?.svg; if (svg) v.svg = svg; });
    if (toMarkdown(back) !== md) warnings.push(`${title}: some text may read differently outside InkSync.`);

    const old = previous[`pages/${name}.blocks.json`];
    const blocks = content.nodes.filter((n) => n.type !== "paragraph" || n.content?.length).map((n) => {
      const source = nodeToMarkdown(n, content.visuals);
      return { type: n.type === "visual" ? "visual" : n.type!, sha256: hash(source) };
    });
    files[`pages/${name}.md`] = encode(md);
    files[`pages/${name}.blocks.json`] = json({ schema_version: 1, id, blocks: reidentify(old ? JSON.parse(decode(old)).blocks : [], blocks, (n) => `b-${hash(`${id}:${n}:${blocks[n]!.sha256}`).slice(0, 16)}`) });
    return { id, title, path: `pages/${name}.md`, ...(content.color ? { color: content.color } : {}) };
  });
  notebook.assets.forEach((a) => { files[a.path] ??= a.bytes; });
  files["notebook.json"] = json({ schema_version: 2, id: notebook.id, title: notebook.title, paper: "ruled", pages });
  return { files, warnings };
};

const titleIn = (md: string) => {
  const first = parse(md).children.find((n) => n.type === "heading");
  // Colour tags are HTML nodes, which are no part of a title.
  const plain = (n: Nodes): string => (n.type === "html" ? "" : "value" in n ? n.value : "children" in n ? n.children.map(plain).join("") : "");
  return first ? plain(first).trim() : "";
};
const baseName = (path: string) => path.replace(/^.*\//, "");

// Version 1 pages had no block markers: a paragraph holding only a picture and a link to the definition is that visual.
const upgradeLinks = (content: PageContent, definitions: Record<string, unknown>, at: (path: string) => Uint8Array | undefined) => {
  content.nodes = content.nodes.map((node) => {
    const text = node.content?.filter((c) => c.type === "text" && c.text?.trim()) ?? [];
    const link = text.length === 1 ? String(text[0]!.marks?.find((m) => m.type === "link")?.attrs?.href ?? "") : "";
    const id = node.type === "paragraph" ? /^\.\.\/visuals\/([\w-]+)\.json$/.exec(link)?.[1] : undefined;
    const read = id && definitions[id] ? readVisual(definitions[id], id) : null;
    if (read?.kind !== "known" || read.visual.type === "mermaid") return node;
    const picture = node.content?.find((c) => c.type === "image");
    const bytes = picture ? at(String(picture.attrs?.src).replace(/^\.\.\//, "")) : undefined;
    const v = { ...(read.visual as unknown as VisualData), id: id!, ...(picture?.attrs?.alt ? { description: String(picture.attrs.alt) } : {}), ...(bytes ? { svg: decode(bytes) } : {}) };
    delete (v as Record<string, unknown>).fallback;
    content.visuals[id!] = v;
    return { type: "visual", attrs: { id, kind: v.type } };
  });
};

// Reads an exported or hand written notebook. Without notebook.json every Markdown file becomes a page.
export const importNotebook = (files: Files, fallbackTitle: string): NotebookContent & { warnings: string[] } => {
  const paths = Object.keys(files).sort();
  const manifestPath = paths.filter((p) => baseName(p) === "notebook.json").sort((a, b) => a.length - b.length)[0];
  const root = manifestPath?.slice(0, -"notebook.json".length) ?? "";
  const at = (path: string) => files[root + path];
  const warnings: string[] = [];
  const definitions: Record<string, unknown> = {};
  for (const path of paths.filter((p) => p.startsWith(`${root}visuals/`) && p.endsWith(".json"))) {
    try { definitions[baseName(path).slice(0, -5)] = JSON.parse(decode(files[path]!)); } catch { warnings.push(`${path} is not valid JSON.`); }
  }

  let title = fallbackTitle;
  let listed: { title: string; path: string; color?: unknown }[] | null = null;
  if (manifestPath) {
    const manifest = upgradeNotebook(JSON.parse(decode(files[manifestPath]!)), (path) => (at(path) ? titleIn(decode(at(path)!)) : "") || baseName(path).replace(/\.md$/, ""));
    title = manifest.title;
    listed = manifest.pages;
  }
  listed ??= paths.filter((p) => /\.(md|markdown)$/i.test(p)).map((path) => ({ path, title: titleIn(decode(files[path]!)) || baseName(path).replace(/\.(md|markdown)$/i, "") }));

  const assets = new Map<string, Uint8Array>();
  const pages = listed.flatMap(({ title: pageTitle, path, color }) => {
    const bytes = at(path);
    if (!bytes) { warnings.push(`${path} is listed but missing.`); return []; }
    const md = decode(bytes).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    let content: PageContent;
    try { content = fromMarkdown(md, definitions, () => `v-${randomUUID()}`); }
    catch { content = { nodes: [rawNode(md)], visuals: {}, warnings: [`${path} could not be read and is kept as source.`] }; }
    warnings.push(...content.warnings);
    if (isOneOf(PAGE_COLORS, color)) content.color = color;
    // The stored drawing is kept as the visual's picture until it is rendered again.
    for (const v of Object.values(content.visuals)) {
      const definition = definitions[v.id] as { fallback?: string } | undefined;
      const picture = definition?.fallback ? at(definition.fallback) : undefined;
      if (picture && definition!.fallback!.endsWith(".svg")) v.svg = decode(picture);
    }
    upgradeLinks(content, definitions, at);
    for (const [, target] of md.matchAll(/\]\(<?(?:\.\.\/|\.\/)?((?:assets|visuals)\/[^)>]+)>?\)/g)) {
      const file = decodeURIComponent(target!);
      // The pictures and definitions of visual blocks are written again from the blocks themselves.
      if (file.replace(/^(assets|visuals)\/|\.(svg|json)$/g, "") in content.visuals) continue;
      const found = at(file);
      if (found && ASSET_PATH.test(file)) assets.set(file, found);
      else warnings.push(`${path}: the file ${file} is missing.`);
    }
    return [{ id: randomUUID(), title: (pageTitle || "Untitled").slice(0, 200), content }];
  });
  return { id: randomUUID(), title: title.slice(0, 200) || fallbackTitle, pages, assets: [...assets].map(([path, bytes]) => ({ path, bytes })), warnings };
};
