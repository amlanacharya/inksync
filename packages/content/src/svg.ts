import createDOMPurify from "dompurify";

export type SafeSvg = { ok: true; svg: string; removed: string[] } | { ok: false; error: "too_large" | "not_svg" };

const REFERENCE = new Set(["href", "xlink:href", "src"]);

const REMOTE_CSS = /@import|expression\(|\\|url\(\s*(?!["']?\s*(?:#|data:image\/(?:png|jpeg|webp|gif);|data:font\/woff2;base64,))/i;

// Runs in a browser. The original source is stored next to the result, and `removed` is shown to the person.
// The result is only ever displayed through an <img>, where scripts, links and network loads are off.
export const sanitiseSvg = (source: string, view: Window & typeof globalThis): SafeSvg => {
  if (source.length > 2_000_000) return { ok: false, error: "too_large" };
  if (/<!ENTITY/i.test(source)) return { ok: false, error: "not_svg" };
  const parsed = new view.DOMParser().parseFromString(source, "image/svg+xml");
  if (parsed.documentElement.localName !== "svg" || parsed.querySelector("parsererror")) return { ok: false, error: "not_svg" };
  const purify = createDOMPurify(view);
  const removed = new Set<string>();
  purify.addHook("uponSanitizeAttribute", (_node, data) => {
    const value = data.attrValue.trim();
    const external = REFERENCE.has(data.attrName) && !/^#|^data:image\/(png|jpeg|webp|gif);base64,/i.test(value);
    if (external || REMOTE_CSS.test(value)) {
      data.keepAttr = false;
      removed.add(`attribute ${data.attrName}`);
    }
  });
  purify.addHook("uponSanitizeElement", (node, data) => {
    if (data.tagName !== "style" || !REMOTE_CSS.test(node.textContent ?? "")) return;
    node.parentNode?.removeChild(node);
    removed.add("element style");
  });
  // Parsed as HTML because DOMPurify's case-sensitive XML mode drops viewBox and similar names.
  const body = purify.sanitize(source, {
    USE_PROFILES: { svg: true, svgFilters: true }, RETURN_DOM: true, ADD_TAGS: ["style"],
    FORBID_TAGS: ["script", "foreignObject", "a", "animate", "set", "animateTransform", "animateMotion"],
  }) as unknown as HTMLElement;
  for (const entry of purify.removed)
    if (!("element" in entry && entry.element.nodeName === "BODY")) removed.add("element" in entry ? `element ${entry.element.nodeName}` : `attribute ${entry.attribute?.name ?? "unknown"}`);
  const root = body.querySelector("svg");
  return root ? { ok: true, svg: new view.XMLSerializer().serializeToString(root), removed: [...removed] } : { ok: false, error: "not_svg" };
};
