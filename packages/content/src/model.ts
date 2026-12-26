import { z } from "zod";


export const Id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/);
const isInside = (path: string) => !path.includes("\\") && !path.includes(":") && path.split("/").every((part) => part !== "" && part !== "." && part !== "..");
export const RelativePath = z.string().max(200).refine(isInside, "path must stay inside the notebook");
const Finite = z.number();
const Interval = z.tuple([Finite, Finite]).refine(([a, b]) => a < b, "interval must increase");
const Expression = z.string().min(1).max(500);
const Series = z.object({ name: z.string(), x: z.array(z.union([Finite, z.string()])), y: z.array(Finite.nullable()) })
  .refine((s) => s.x.length === s.y.length, "x and y must have the same length");

export const Provenance = z.looseObject({
  source_name: z.string(), source_sha256: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  locator: z.string().describe("Page, section or line range in the source"),
  converter: z.string().optional(), warnings: z.array(z.string()).default([]),
});

// Excalidraw's own element format, stored as is so that no field is lost and other tools can open it.
const Drawing = {
  engine: z.literal("excalidraw"), engine_version: z.number().int(),
  elements: z.array(z.looseObject({ id: z.string(), type: z.string(), x: Finite, y: Finite })),
};

export const payloads = {
  equation: z.looseObject({ latex: z.string().max(10_000) }),
  function_plot: z.looseObject({
    expressions: z.array(Expression).min(1).max(12), parameters: z.record(z.string().regex(/^[A-Za-z]$/), Finite),
    sliders: z.record(z.string(), Interval).optional(), domain: Interval, range: Interval.optional(),
  }),
  vectors: z.looseObject({ vectors: z.array(z.object({ id: Id, from: z.tuple([Finite, Finite]), to: z.tuple([Finite, Finite]), label: z.string().optional() })), points: z.array(z.tuple([Finite, Finite])).default([]) }),
  chart: z.looseObject({ chart: z.enum(["scatter", "line", "bar"]), series: z.array(Series).min(1), x_label: z.string().optional(), y_label: z.string().optional() }),
  mermaid: z.looseObject({ source: z.string().max(50_000) }),
  svg: z.looseObject({ source: z.string().max(2_000_000).describe("Original markup, never displayed directly"), removed: z.array(z.string()).default([]) }),
  sketch: z.looseObject(Drawing),
  wireframe: z.looseObject({ ...Drawing, frame: z.enum(["phone", "tablet", "desktop"]).optional() }),
  handwriting: z.looseObject({
    strokes: z.array(z.looseObject({ id: Id, points: z.array(z.array(Finite).min(2).max(4)).describe("[x, y, pressure?, milliseconds?]") })),
    transcription: z.string().default(""),
  }),
  image: z.looseObject({ asset: RelativePath, sha256: z.string().regex(/^[0-9a-f]{64}$/), alt: z.string() }),
};
export type VisualType = keyof typeof payloads;

export const Visual = z.looseObject({
  schema_version: z.number().int().positive(), id: Id, type: z.string(), caption: z.string().default(""),
  description: z.string().optional().describe("Plain text for screen readers and AI tools"),
  fallback: RelativePath.optional(), provenance: Provenance.optional(), payload: z.unknown(),
});
export const Page = z.looseObject({
  schema_version: z.literal(1), id: Id,
  blocks: z.array(z.looseObject({ id: Id, type: z.string(), sha256: z.string().describe("Hash of the Markdown source, used to find the block again after an outside edit") })),
});
export const Notebook = z.looseObject({
  schema_version: z.literal(2), id: Id, title: z.string(), paper: z.enum(["ruled", "grid", "dotted", "plain"]).default("ruled"),
  pages: z.array(z.looseObject({ id: Id, title: z.string(), path: RelativePath })),
});

export type Reading =
  | { kind: "known"; visual: z.infer<typeof Visual> }
  | { kind: "opaque"; raw: unknown; reason: string };

const VISUAL_VERSION = 2;

// The handoff samples are version 1. Fields that version 2 does not name are carried along.
const upgradeVisual = (raw: any, fallbackId: string): unknown => {
  if (raw?.schema_version !== 1) return raw;
  const { schema_version: _v, id = fallbackId, type, caption = "", ...rest } = raw;
  const payload = type === "function_plot" ? (({ expression, ...r }) => ({ ...r, expressions: [expression] }))(rest) : rest;
  return { schema_version: VISUAL_VERSION, id, type, caption, payload };
};

// Never throws and never drops: anything this version cannot understand is returned whole, to be shown and exported unchanged.
export const readVisual = (raw: unknown, fallbackId: string): Reading => {
  const envelope = Visual.safeParse(upgradeVisual(raw, fallbackId));
  if (!envelope.success) return { kind: "opaque", raw, reason: "invalid_envelope" };
  const visual = envelope.data;
  if (visual.schema_version > VISUAL_VERSION) return { kind: "opaque", raw, reason: "newer_version" };
  if (!Object.hasOwn(payloads, visual.type)) return { kind: "opaque", raw, reason: "unknown_type" };
  const payload = payloads[visual.type as VisualType].safeParse(visual.payload);
  return payload.success ? { kind: "known", visual: { ...visual, payload: payload.data } } : { kind: "opaque", raw, reason: "invalid_payload" };
};

export const upgradeNotebook = (raw: any, titleOf: (path: string) => string): z.infer<typeof Notebook> =>
  Notebook.parse(raw.schema_version === 1
    ? { ...raw, schema_version: 2, pages: raw.pages.map((path: string) => ({ id: path.replace(/^.*\//, "").replace(/\.md$/, ""), title: titleOf(path), path })) }
    : raw);

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
const escapeAlt = (text: string) => oneLine(text).replace(/([\\[\]])/g, "\\$1");

// Readable in any Markdown viewer: a picture, a link to the definition, and comments that mark the block.
export const visualToMarkdown = (v: z.infer<typeof Visual>): string => {
  const p = (v.payload ?? {}) as Record<string, string>;
  const fence = v.type === "mermaid" ? ["```mermaid", p.source!.trimEnd(), "```"] : v.type === "equation" ? ["$$", p.latex!.trim(), "$$"] : [];
  // A diagram or formula that was typed as plain Markdown stays plain until it gets a caption.
  if (v.plain && !v.caption && fence.length) return fence.join("\n");
  return [
    `<!-- inksync:begin ${v.id} -->`,
    ...(v.caption ? ["", `**${oneLine(v.caption).replace(/([\\*_`<\[\]])/g, "\\$1")}**`] : []),
    ...(fence.length ? ["", ...fence] : []),
    ...(v.fallback ? ["", `![${escapeAlt(v.description || v.caption)}](../${v.fallback})`] : []),
    ...(v.type === "handwriting" && p.transcription ? ["", `Transcription: ${oneLine(p.transcription).replace(/([\\*_`<\[\]])/g, "\\$1")}`] : []),
    "", `[Editable definition](../visuals/${v.id}.json)`, "",
    `<!-- inksync:end ${v.id} -->`,
  ].join("\n");
};

export const jsonSchemas = () => ({
  "notebook.v2": z.toJSONSchema(Notebook, { io: "input" }), "page.v1": z.toJSONSchema(Page, { io: "input" }), "visual.v2": z.toJSONSchema(Visual, { io: "input" }),
  ...Object.fromEntries(Object.entries(payloads).map(([name, schema]) => [`payload.${name}.v2`, z.toJSONSchema(schema, { io: "input" })])),
});
