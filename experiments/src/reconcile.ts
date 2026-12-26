import { diff3Merge } from "node-diff3";
import { splitBlocks } from "./markdown.ts";

export type Merged = { blocks: string[] } | { conflict: { base: string[]; live: string[]; remote: string[] } };

// Merges whole Markdown blocks. A block changed on both sides is returned with every version, never chosen here.
export const mergePages = (base: string, live: string, remote: string): Merged[] => {
  const [b, l, r] = [base, live, remote].map((md) => splitBlocks(md).map((x) => x.source)) as [string[], string[], string[]];
  return diff3Merge(l, b, r, { excludeFalseConflicts: true }).map((region) =>
    region.ok ? { blocks: region.ok } : { conflict: { base: region.conflict!.o, live: region.conflict!.a, remote: region.conflict!.b } });
};

// Finds the stored id of each block after an outside edit: exact text first, then the only unmatched block between
// two matched neighbours. A block without a certain match gets a new id.
export const reidentify = (known: { id: string; source: string }[], next: string[], newId: () => string): string[] => {
  const free = new Set(known.keys());
  const match = next.map((source) => {
    const i = known.findIndex((k, n) => free.has(n) && k.source === source);
    if (i >= 0) free.delete(i);
    return i;
  });
  return match.map((found, n) => {
    if (found >= 0) return known[found]!.id;
    const previous = n === 0 ? -1 : match[n - 1]!;
    const following = n === next.length - 1 ? known.length : match[n + 1]!;
    const only = previous + 1;
    const certain = (n === 0 || previous >= 0) && following === only + 1 && free.has(only);
    if (certain) free.delete(only);
    return certain ? known[only]!.id : newId();
  });
};
