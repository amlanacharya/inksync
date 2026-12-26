import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

const PAGE_HEIGHT = 960;
type Break = { at: number; fill: number; page: number };
const key = new PluginKey<Break[]>("pagination");

// A block that would cross the end of a sheet starts the next one. A block taller than a sheet runs on; nothing is cut.
export const breaks = (blocks: { at: number; top: number; height: number }[], sheet = PAGE_HEIGHT): Break[] => {
  const out: Break[] = [];
  let start = blocks[0]?.top ?? 0;
  for (const block of blocks) {
    if (block.top > start && block.top + block.height - start > sheet) {
      out.push({ at: block.at, fill: Math.max(0, Math.round(sheet - (block.top - start))), page: out.length + 1 });
      start = block.top;
    }
  }
  return out;
};

const spacer = ({ fill, page }: Break) => () => {
  const element = document.createElement("div");
  element.className = "page-break";
  element.contentEditable = "false";
  element.style.paddingTop = `${fill}px`;
  element.append(Object.assign(document.createElement("span"), { textContent: `End of sheet ${page}` }));
  return element;
};

const measure = (view: EditorView) => {
  const blocks: { at: number; top: number; height: number }[] = [];
  let added = 0;
  const spacers = [...view.dom.querySelectorAll<HTMLElement>(":scope > .page-break")];
  view.state.doc.forEach((_node, at) => {
    const element = view.nodeDOM(at) as HTMLElement | null;
    if (!element?.offsetParent) return;
    while (spacers.length && spacers[0]!.offsetTop < element.offsetTop) added += spacers.shift()!.offsetHeight;
    blocks.push({ at, top: element.offsetTop - added, height: element.offsetHeight });
  });
  return breaks(blocks);
};

export const Pagination = Extension.create<{ enabled: () => boolean }>({
  name: "pagination",
  addOptions: () => ({ enabled: () => false }),
  addProseMirrorPlugins() {
    const { enabled } = this.options;
    return [new Plugin<Break[]>({
      key,
      state: { init: () => [], apply: (tr, value) => tr.getMeta(key) ?? value.map((b) => ({ ...b, at: tr.mapping.map(b.at) })) },
      props: { decorations(state) { return DecorationSet.create(state.doc, (key.getState(state) ?? []).map((b) => Decoration.widget(b.at, spacer(b), { side: -1, key: `${b.page}:${b.fill}`, ignoreSelection: true }))); } },
      view: (view) => {
        let frame = 0;
        const update = () => {
          cancelAnimationFrame(frame);
          frame = requestAnimationFrame(() => {
            const next = enabled() ? measure(view) : [];
            const now = key.getState(view.state) ?? [];
            if (JSON.stringify(next) !== JSON.stringify(now)) view.dispatch(view.state.tr.setMeta(key, next).setMeta("addToHistory", false));
          });
        };
        // Pictures and fonts change block heights without changing the document.
        const resized = new ResizeObserver(update);
        resized.observe(view.dom);
        view.dom.addEventListener("load", update, true);
        update();
        return { update, destroy: () => { cancelAnimationFrame(frame); resized.disconnect(); view.dom.removeEventListener("load", update, true); } };
      },
    })];
  },
});
