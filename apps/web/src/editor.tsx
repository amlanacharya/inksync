import { HIGHLIGHT_COLORS, isOneOf, PAGE_COLORS, TEXT_COLORS } from "@inksync/content/colors";
import { schemaExtensions } from "@inksync/content/schema";
import { patchVisual } from "@inksync/content/visuals";
import { Collaboration } from "@tiptap/extension-collaboration";
import { Image } from "@tiptap/extension-image";
import { InlineMath } from "@tiptap/extension-mathematics";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import "katex/dist/katex.min.css";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Doc } from "yjs";
import { Pagination } from "./pagination.ts";
import { Dialog } from "./ui.tsx";
import { distinctVisuals, VisualBlock } from "./visuals/extension.ts";
import { mathHtml, VisualContext } from "./visuals/frame.tsx";
import { initialPayload, KINDS, shortId, type Kind } from "./visuals/kinds.ts";

export type Layout = "continuous" | "pages";
type Formula = { latex: string; at: number | null };

// Pictures named relative to the notebook's files are served from this notebook. Nothing is loaded from elsewhere.
const notebookImage = (notebookId: string) => Image.extend({
  renderHTML({ HTMLAttributes }) {
    const file = /^(?:\.\.\/|\.\/)?((?:assets|visuals)\/.+)$/.exec(String(HTMLAttributes.src))?.[1];
    return ["img", { ...HTMLAttributes, ...(file ? { src: `/api/notebooks/${notebookId}/files/${file}` } : {}) }];
  },
});

// Adding a node or mark in @inksync/content means raising EDITOR_SCHEMA in @inksync/shared.
const extensions = (document: Doc, notebookId: string, editFormula: (f: Formula) => void, layout: () => Layout) => [
  ...schemaExtensions({
    visual: VisualBlock, image: notebookImage(notebookId),
    inlineMath: InlineMath.configure({ onClick: (node, at) => editFormula({ latex: String(node.attrs.latex), at }), katexOptions: { throwOnError: false, trust: false } }),
    checkboxLabel: (text) => `Done: ${text || "empty item"}`,
  }),
  Collaboration.configure({ document }), distinctVisuals(document), Placeholder.configure({ placeholder: "Start writing" }),
  Pagination.configure({ enabled: () => layout() === "pages" }),
];

type Tool = { label: string; text: string; active?: (e: Editor) => boolean; enabled?: (e: Editor) => boolean; run: (e: Editor) => void };
const heading = (level: 1 | 2 | 3): Tool => ({
  label: `Heading ${level}`, text: `H${level}`, active: (e) => e.isActive("heading", { level }), run: (e) => { e.chain().focus().toggleHeading({ level }).run(); },
});
const inTable = (e: Editor) => e.isActive("table");
const GROUPS: { name: string; when?: (e: Editor) => boolean; tools: Tool[] }[] = [
  { name: "History", tools: [
    { label: "Undo", text: "Undo", enabled: (e) => e.can().undo(), run: (e) => { e.chain().focus().undo().run(); } },
    { label: "Redo", text: "Redo", enabled: (e) => e.can().redo(), run: (e) => { e.chain().focus().redo().run(); } },
  ] },
  { name: "Text", tools: [
    heading(1), heading(2), heading(3),
    { label: "Bold", text: "Bold", active: (e) => e.isActive("bold"), run: (e) => { e.chain().focus().toggleBold().run(); } },
    { label: "Italic", text: "Italic", active: (e) => e.isActive("italic"), run: (e) => { e.chain().focus().toggleItalic().run(); } },
    { label: "Highlight", text: "Highlight", active: (e) => e.isActive("highlight"), run: (e) => { e.chain().focus().toggleHighlight().run(); } },
  ] },
  { name: "Lists and tables", tools: [
    { label: "Bulleted list", text: "Bullets", active: (e) => e.isActive("bulletList"), run: (e) => { e.chain().focus().toggleBulletList().run(); } },
    { label: "Numbered list", text: "Numbers", active: (e) => e.isActive("orderedList"), run: (e) => { e.chain().focus().toggleOrderedList().run(); } },
    { label: "Checklist", text: "Checklist", active: (e) => e.isActive("taskList"), run: (e) => { e.chain().focus().toggleTaskList().run(); } },
    { label: "Insert table", text: "Table", enabled: (e) => !inTable(e), run: (e) => { e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); } },
  ] },
  { name: "Table", when: inTable, tools: [
    { label: "Add row below", text: "Add row", run: (e) => { e.chain().focus().addRowAfter().run(); } },
    { label: "Add column to the right", text: "Add column", run: (e) => { e.chain().focus().addColumnAfter().run(); } },
    { label: "Delete row", text: "Delete row", run: (e) => { e.chain().focus().deleteRow().run(); } },
    { label: "Delete column", text: "Delete column", run: (e) => { e.chain().focus().deleteColumn().run(); } },
    { label: "Delete table", text: "Delete table", run: (e) => { e.chain().focus().deleteTable().run(); } },
  ] },
];

// Tiptap returns focus one frame later, which would drop keys typed straight after a command, so focus is moved first.
const label = (name: string) => name[0]!.toUpperCase() + name.slice(1);
// A list that applies what is picked. "none" takes the colour off again.
const Colors = ({ name, none, names, value, disabled, pick }: { name: string; none: string; names: readonly string[]; value: string; disabled: boolean; pick: (color: string | null) => void }) => (
  <select aria-label={name} value={value} disabled={disabled} onChange={(e) => pick(e.target.value === "none" ? null : e.target.value)}>
    <option value="" disabled hidden>{name}</option>
    <option value="none">{none}</option>
    {names.map((n) => <option key={n} value={n}>{label(n)}</option>)}
  </select>
);

const Toolbar = ({ editor, insert, formula, pageColor, setPageColor }: { editor: Editor; insert: (kind: Kind) => void; formula: () => void; pageColor: string; setPageColor: (color: string | null) => void }) => {
  const colors = useEditorState({
    editor, selector: ({ editor: e }) => ({ text: String(e.getAttributes("textColor").color ?? ""), highlight: String(e.getAttributes("highlight").color ?? "") }),
  });
  const groups = useEditorState({
    editor,
    selector: ({ editor: e }) => GROUPS.map((g) => ({ shown: g.when?.(e) ?? true, tools: g.tools.map((t) => ({ active: t.active?.(e), enabled: t.enabled?.(e) ?? true })) })),
  });
  return (
    <div className="toolbar" role="group" aria-label="Formatting">
      {GROUPS.map((group, g) => groups[g]!.shown && (
        <div key={group.name} role="group" aria-label={group.name}>
          {group.tools.map((tool, t) => (
            <button key={tool.label} aria-label={tool.label} aria-pressed={groups[g]!.tools[t]!.active} disabled={!groups[g]!.tools[t]!.enabled || !editor.isEditable}
              onMouseDown={(e) => e.preventDefault()} onClick={() => { editor.view.focus(); tool.run(editor); }}>{tool.text}</button>
          ))}
        </div>
      ))}
      <div role="group" aria-label="Colours">
        <Colors name="Text colour" none="Default text" names={TEXT_COLORS} value={colors.text} disabled={!editor.isEditable}
          pick={(color) => { editor.view.focus(); const c = editor.chain(); (color ? c.setMark("textColor", { color }) : c.unsetMark("textColor")).run(); }} />
        <Colors name="Highlight colour" none="No highlight" names={["yellow", ...HIGHLIGHT_COLORS]} value={colors.highlight} disabled={!editor.isEditable}
          pick={(color) => { editor.view.focus(); const c = editor.chain(); (color ? c.setMark("highlight", { color: color === "yellow" ? null : color }) : c.unsetMark("highlight")).run(); }} />
        <Colors name="Page colour" none="Cream page" names={PAGE_COLORS} value={pageColor} disabled={!editor.isEditable} pick={setPageColor} />
      </div>
      <div role="group" aria-label="Insert">
        <button onClick={formula} disabled={!editor.isEditable}>Formula</button>
        <select aria-label="Insert a visual" value="" disabled={!editor.isEditable} onChange={(e) => insert(e.target.value as Kind)}>
          <option value="" disabled>Insert visual</option>
          {Object.entries(KINDS).map(([kind, name]) => <option key={kind} value={kind}>{name}</option>)}
        </select>
      </div>
    </div>
  );
};

const FormulaDialog = ({ formula, onSave, onClose }: { formula: Formula; onSave: (latex: string) => void; onClose: () => void }) => {
  const [latex, setLatex] = useState(formula.latex);
  const result = mathHtml(latex, false);
  return (
    <Dialog title="Formula in the text" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); onSave(latex.trim()); }}>
        <label>LaTeX<input value={latex} onChange={(e) => setLatex(e.target.value)} spellCheck={false} autoFocus /></label>
        {result.ok ? <div className="math" aria-label="Preview" dangerouslySetInnerHTML={{ __html: result.html }} /> : <p className="problem" role="alert">{result.error}</p>}
        <div className="actions"><button type="button" onClick={onClose}>Cancel</button><button className="primary" disabled={!latex.trim() || !result.ok}>Save formula</button></div>
      </form>
    </Dialog>
  );
};

export const PageEditor = ({ document, notebookId, title, editable, layout }: { document: Doc; notebookId: string; title: string; editable: boolean; layout: Layout }) => {
  const [formula, setFormula] = useState<Formula | null>(null);
  const current = useRef(layout);
  current.current = layout;
  const context = useMemo(() => ({ document, opened: new Set<string>() }), [document]);
  const editor = useEditor({
    extensions: extensions(document, notebookId, setFormula, () => current.current), editable,
    editorProps: { attributes: { role: "textbox", "aria-multiline": "true", "aria-label": `Page: ${title}`, class: "paper" } },
  }, [document]);
  if (editor && editor.isEditable !== editable) queueMicrotask(() => editor.setEditable(editable));
  useEffect(() => { editor?.view.dispatch(editor.state.tr.setMeta("layout", layout)); }, [editor, layout]);
  // The page's colour is kept in the page document, so it is saved and shared like the text.
  const settings = useMemo(() => document.getMap("page"), [document]);
  const stored = useSyncExternalStore(
    useCallback((changed: () => void) => { settings.observe(changed); return () => settings.unobserve(changed); }, [settings]),
    () => settings.get("color"));
  const pageColor = isOneOf(PAGE_COLORS, stored) ? stored : "";
  if (!editor) return null;
  const setPageColor = (color: string | null) => { if (color) settings.set("color", color); else settings.delete("color"); };
  const insert = (kind: Kind) => {
    const id = shortId();
    patchVisual(document, id, { schema_version: 2, type: kind, caption: "", payload: initialPayload(kind) });
    context.opened.add(id);
    editor.chain().focus().insertContent([{ type: "visual", attrs: { id, kind } }, { type: "paragraph" }]).run();
  };
  const save = (latex: string) => {
    if (formula!.at === null) editor.chain().focus().insertInlineMath({ latex }).run();
    else editor.chain().focus().updateInlineMath({ latex, pos: formula!.at }).run();
    setFormula(null);
  };
  return (
    <VisualContext.Provider value={context}>
      <Toolbar editor={editor} insert={insert} formula={() => setFormula({ latex: "", at: null })} pageColor={pageColor} setPageColor={setPageColor} />
      <EditorContent editor={editor} className={`desk ${layout}${pageColor ? ` tint-${pageColor}` : ""}`} />
      {formula && <FormulaDialog formula={formula} onSave={save} onClose={() => setFormula(null)} />}
    </VisualContext.Provider>
  );
};
