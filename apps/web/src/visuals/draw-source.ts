import { sanitiseSvg } from "@inksync/content/svg";
import type { Drawn } from "./render.ts";

export const svgSource = (source: string): Drawn => {
  if (!source.trim()) return { ok: false, error: "Paste SVG markup or choose a file." };
  const result = sanitiseSvg(source, window);
  if (!result.ok) return { ok: false, error: result.error === "too_large" ? "The file is larger than 2 MB." : "This is not a readable SVG picture." };
  return { ok: true, svg: result.svg, ...(result.removed.length ? { warnings: [`Removed for safety: ${[...new Set(result.removed)].join(", ")}.`] } : {}) };
};

// Loaded only when a page holds a diagram. The same source and id give the same picture.
export const mermaidSvg = async (id: string, source: string): Promise<Drawn> => {
  if (!source.trim()) return { ok: false, error: "Type a diagram, for example flowchart LR." };
  if (source.length > 50_000) return { ok: false, error: "The diagram source is too long." };
  const { default: mermaid } = await import("mermaid");
  mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: "neutral", htmlLabels: false, deterministicIds: true, deterministicIDSeed: id } as never);
  try {
    await mermaid.parse(source);
    const { svg } = await mermaid.render(`m-${id}`, source);
    const cleaned = svgSource(svg.replace(/(<svg[^>]*?)width="100%"/, (_all, open: string) => open));
    // What the policy strips from a generated diagram is of no interest to the person.
    return cleaned.ok ? { ok: true, svg: cleaned.svg } : cleaned;
  } catch (error) {
    document.getElementById(`dm-${id}`)?.remove();
    return { ok: false, error: `The diagram has a mistake. ${String((error as Error).message).split("\n").slice(0, 3).join(" ")}` };
  }
};
