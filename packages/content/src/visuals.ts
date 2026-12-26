import * as Y from "yjs";

// A visual as it is handled and stored: the fields of visuals/<id>.json, plus the picture used as its fallback.
export type VisualData = {
  schema_version: number; id: string; type: string; caption: string; description?: string; payload: Record<string, unknown>;
  svg?: string; plain?: boolean; opaque?: unknown; [key: string]: unknown;
};

// How each payload field is shared, so that two people changing different parts both keep their change.
const TEXT = new Set(["source", "latex", "transcription"]);
const LISTS = new Set(["elements", "strokes"]);
const BY_KEY = new Set(["parameters", "sliders"]);
type Item = { id: string; index?: string; order?: number };

export const visuals = (doc: Y.Doc) => doc.getMap<Y.Map<unknown>>("visuals");

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Changes only the span that differs, so that typing in two places merges.
export const editText = (text: Y.Text, next: string) => {
  const now = text.toString();
  if (now === next) return;
  let start = 0;
  while (start < now.length && now[start] === next[start]) start++;
  let end = 0;
  while (end < now.length - start && end < next.length - start && now[now.length - 1 - end] === next[next.length - 1 - end]) end++;
  text.delete(start, now.length - start - end);
  text.insert(start, next.slice(start, next.length - end));
};

const child = <T extends Y.Map<unknown> | Y.Text>(parent: Y.Map<unknown>, key: string, make: () => T): T => {
  let value = parent.get(key) as T | undefined;
  if (!value) parent.set(key, (value = make()));
  return value;
};

// A stroke keeps the place it was given when drawn, so erasing one never rewrites the others.
const writeStrokes = (map: Y.Map<unknown>, items: Item[]) => {
  const keys = new Set(items.map((i) => i.id));
  [...map.keys()].filter((k) => !keys.has(k)).forEach((k) => map.delete(k));
  let last = Math.max(-1, ...[...map.values()].map((v) => (v as Item).order ?? 0));
  items.forEach((item) => { if (!map.has(item.id)) map.set(item.id, { ...item, order: item.order ?? ++last }); });
};

const writeMap = (map: Y.Map<unknown>, next: [string, unknown][], remove: boolean) => {
  if (remove) { const keys = new Set(next.map(([k]) => k)); [...map.keys()].filter((k) => !keys.has(k)).forEach((k) => map.delete(k)); }
  next.forEach(([key, value]) => { if (!same(map.get(key), value)) map.set(key, value); });
};

// An element of a drawing is its own map, so a move by one person and a new label by another both stay.
// A removed element stays, marked deleted, so a list that has not yet seen a new element cannot take it away.
const writeElements = (map: Y.Map<unknown>, items: Item[]) => {
  items.forEach((item) => writeMap(child(map, item.id, () => new Y.Map()), Object.entries(item), true));
};

// Writes only what changed. Fields that are not given stay as they are.
export const patchVisual = (doc: Y.Doc, id: string, patch: Partial<VisualData>, origin: unknown = "local") => doc.transact(() => {
  const all = visuals(doc);
  let entry = all.get(id);
  if (!entry) all.set(id, (entry = new Y.Map()));
  const { payload, ...fields } = patch;
  writeMap(entry, Object.entries({ ...fields, id }).filter(([, v]) => v !== undefined), false);
  if (!payload) return;
  const target = child(entry, "payload", () => new Y.Map<unknown>());
  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined) target.delete(key);
    else if (TEXT.has(key)) editText(child(target, key, () => new Y.Text()), String(value));
    else if (BY_KEY.has(key)) writeMap(child(target, key, () => new Y.Map()), Object.entries(value as object), true);
    else if (key === "elements") writeElements(child(target, key, () => new Y.Map()), value as Item[]);
    // Strokes are never changed after they are drawn, so each is one value.
    else if (key === "strokes") writeStrokes(child(target, key, () => new Y.Map()), value as Item[]);
    else if (!same(target.get(key), value)) target.set(key, value);
  }
}, origin);

const ordered = (map: Y.Map<unknown>) =>
  ([...map.values()].map((v) => (v instanceof Y.Map ? Object.fromEntries(v.entries()) : v)) as Item[]).sort((a, b) => ((a.index ?? a.order ?? 0) < (b.index ?? b.order ?? 0) ? -1 : (a.index ?? a.order ?? 0) > (b.index ?? b.order ?? 0) ? 1 : a.id.localeCompare(b.id)));

export const readVisualData = (doc: Y.Doc, id: string): VisualData | null => {
  const entry = visuals(doc).get(id);
  if (!entry) return null;
  const { payload, ...fields } = Object.fromEntries(entry.entries()) as Record<string, unknown>;
  const read = payload instanceof Y.Map
    ? Object.fromEntries([...payload.entries()].map(([k, v]) => [k, v instanceof Y.Text ? v.toString() : v instanceof Y.Map ? (LISTS.has(k) ? ordered(v) : Object.fromEntries(v.entries())) : v]))
    : {};
  return { caption: "", schema_version: 2, type: "unknown", ...fields, id, payload: read } as VisualData;
};
