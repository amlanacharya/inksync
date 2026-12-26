import { Collaboration } from "@tiptap/extension-collaboration";
import { Highlight } from "@tiptap/extension-highlight";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { TableKit } from "@tiptap/extension-table";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import type { Doc } from "yjs";

// Adding a node or mark here means raising EDITOR_SCHEMA in @inksync/shared.
const extensions = (document: Doc) => [
  StarterKit.configure({ undoRedo: false, heading: { levels: [1, 2, 3] }, link: { openOnClick: false, protocols: ["http", "https", "mailto"] } }),
  Highlight, TaskList, TaskItem.configure({ nested: true, a11y: { checkboxLabel: (node) => `Done: ${node.textContent || "empty item"}` } }),
  TableKit.configure({ table: { resizable: false } }), Collaboration.configure({ document }),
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
const Toolbar = ({ editor }: { editor: Editor }) => {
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
    </div>
  );
};

export const PageEditor = ({ document, title, editable }: { document: Doc; title: string; editable: boolean }) => {
  const editor = useEditor({
    extensions: extensions(document), editable,
    editorProps: { attributes: { role: "textbox", "aria-multiline": "true", "aria-label": `Page: ${title}`, class: "paper" } },
  }, [document]);
  if (editor && editor.isEditable !== editable) queueMicrotask(() => editor.setEditable(editable));
  return editor ? <><Toolbar editor={editor} /><EditorContent editor={editor} className="desk" /></> : null;
};
