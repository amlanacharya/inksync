import * as Y from "yjs";

type Point = [x: number, y: number, pressure: number, t: number];
export type Stroke = { id: string; author: string; points: Point[] };
export type Conflict = { key: string; kept: unknown; replaced: unknown };

// Strokes are never edited in place. Erasing adds the id to a tombstone map, so erase and draw cannot overwrite each other.
export const ink = (doc: Y.Doc) => {
  const strokes = doc.getArray<Stroke>("strokes");
  const erased = doc.getMap<true>("erased");
  return {
    strokes, erased,
    draw: (stroke: Stroke, origin: unknown) => doc.transact(() => strokes.push([stroke]), origin),
    erase: (id: string, origin: unknown) => doc.transact(() => erased.set(id, true), origin),
    visible: () => strokes.toArray().filter((s) => !erased.has(s.id)),
  };
};

type Versioned = { value: unknown; rev: string; saw: string | null };

// Every write names the revision it replaced. A replacement that did not see the current one is a real conflict:
// Yjs still converges on one value, and both values are handed to the review screen.
export const parameters = (map: Y.Map<Versioned>, onConflict: (c: Conflict) => void) => {
  map.observe((event, tx) => {
    if (tx.local) return;
    event.changes.keys.forEach((change, key) => {
      const old = change.oldValue as Versioned | undefined;
      const now = map.get(key);
      if (old && now && now.saw !== old.rev && now.rev !== old.rev) onConflict({ key, kept: now.value, replaced: old.value });
    });
  });
  return {
    set: (key: string, value: unknown) =>
      map.set(key, { value, rev: crypto.randomUUID(), saw: map.get(key)?.rev ?? null }),
    get: (key: string) => map.get(key)?.value,
  };
};

export const sync = (a: Y.Doc, b: Y.Doc) => {
  const [fromA, fromB] = [Y.encodeStateAsUpdate(a, Y.encodeStateVector(b)), Y.encodeStateAsUpdate(b, Y.encodeStateVector(a))];
  Y.applyUpdate(b, fromA, "remote");
  Y.applyUpdate(a, fromB, "remote");
};
