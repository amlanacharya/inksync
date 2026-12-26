import { Visual } from "@inksync/content/schema";
import { patchVisual, readVisualData } from "@inksync/content/visuals";
import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { isChangeOrigin } from "@tiptap/extension-collaboration";
import { ReactNodeViewRenderer } from "@tiptap/react";
import type * as Y from "yjs";
import { VisualView } from "./frame.tsx";
import { shortId } from "./kinds.ts";

// Events inside a visual belong to its own controls, not to the text editor.
export const VisualBlock = Visual.extend({ addNodeView: () => ReactNodeViewRenderer(VisualView, { stopEvent: () => true }) });

// A pasted copy of a visual gets its own definition, so that changing one does not change the other.
export const distinctVisuals = (doc: Y.Doc) => Extension.create({
  name: "distinctVisuals",
  addProseMirrorPlugins: () => [new Plugin({
    appendTransaction: (transactions, _before, state) => {
      if (!transactions.some((t) => t.docChanged && !isChangeOrigin(t))) return null;
      const seen = new Set<string>();
      const tr = state.tr;
      state.doc.descendants((node, at) => {
        if (node.type.name !== "visual") return true;
        const id = String(node.attrs.id);
        const data = seen.has(id) ? readVisualData(doc, id) : null;
        if (!seen.has(id)) seen.add(id);
        else if (data) {
          const copy = shortId();
          patchVisual(doc, copy, { ...data, id: copy });
          tr.setNodeMarkup(at, undefined, { ...node.attrs, id: copy });
        }
        return false;
      });
      return tr.docChanged ? tr : null;
    },
  })],
});
