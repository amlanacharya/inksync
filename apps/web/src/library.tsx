import { RECOVERY_DAYS, type Change, type Notebook, type SearchResult } from "@inksync/shared";
import { useCallback, useEffect, useState } from "react";
import { api, ApiError, messageFor } from "./api.ts";
import { go } from "./route.ts";
import { ConfirmDialog, Problem, TitleDialog } from "./ui.tsx";

type Shelf = "active" | "archived" | "deleted";
const SHELVES: Record<Shelf, string> = { active: "Notebooks", archived: "Archived", deleted: "Deleted" };
const shelfOf = (n: Notebook): Shelf => (n.deletedAt ? "deleted" : n.archivedAt ? "archived" : "active");
type Open = { kind: "create" } | { kind: "rename" | "delete"; notebook: Notebook } | null;

export const Library = ({ onSignedOut }: { onSignedOut: () => void }) => {
  const [notebooks, setNotebooks] = useState<Notebook[] | null>(null);
  const [shelf, setShelf] = useState<Shelf>("active");
  const [open, setOpen] = useState<Open>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const run = useCallback(async (work: () => Promise<unknown>) => {
    try {
      setProblem(null);
      await work();
      setNotebooks(await api.notebooks());
      setOpen(null);
    } catch (error) {
      if ((error as ApiError).code === "not_signed_in") onSignedOut();
      setOpen(null);
      setProblem(messageFor(error));
    }
  }, [onSignedOut]);
  useEffect(() => { document.title = "InkSync"; void run(async () => {}); }, [run]);

  const [query, setQuery] = useState("");
  const [found, setFound] = useState<SearchResult[] | null>(null);
  const [imported, setImported] = useState<string | null>(null);
  useEffect(() => {
    if (!query.trim()) { setFound(null); return; }
    let current = true;
    const timer = setTimeout(() => api.search(query.trim()).then((r) => { if (current) setFound(r); }, (e) => setProblem(messageFor(e))), 250);
    return () => { current = false; clearTimeout(timer); };
  }, [query]);
  const importFile = (file: File) => run(async () => {
    const result = await api.importFile(file);
    setImported(result.warnings.join(" "));
    if (!result.warnings.length) go(`/n/${result.notebookId}/p/${result.pageId}`);
  });
  const change = (n: Notebook, c: Change) => run(() => api.changeNotebook(n.id, c));
  const shown = notebooks?.filter((n) => shelfOf(n) === shelf);
  return (
    <div className="library">
      <header>
        <h1 className="brand">InkSync</h1>
        <button onClick={() => void run(async () => { await api.signOut(); onSignedOut(); })}>Sign out</button>
      </header>
      <main>
        <nav aria-label="Shelves">
          {(Object.keys(SHELVES) as Shelf[]).map((s) => <button key={s} aria-current={s === shelf ? "page" : undefined} onClick={() => setShelf(s)}>{SHELVES[s]}</button>)}
          <label className="button import">Import<input type="file" accept=".md,.markdown,.zip" aria-label="Import a notebook" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void importFile(file); }} /></label>
          <button className="primary" onClick={() => setOpen({ kind: "create" })}>New notebook</button>
        </nav>
        <label className="search">Search notes<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <Problem text={problem} />
        {imported && <p className="notice" role="alert">Imported with warnings. {imported}</p>}
        {found && <section aria-label="Search results">
          {found.length === 0 ? <p className="empty">Nothing matches.</p> : <ul className="found">{found.map((r) => (
            <li key={r.pageId}><a href={`/n/${r.notebookId}/p/${r.pageId}`} onClick={(e) => { e.preventDefault(); go(`/n/${r.notebookId}/p/${r.pageId}`); }}>{r.pageTitle}</a>
              <small>{r.notebookTitle}</small><span>{r.snippet}</span></li>
          ))}</ul>}
        </section>}
        {!shown && !problem && <p role="status">Loading your notebooks</p>}
        {shown?.length === 0 && <p className="empty">{shelf === "active" ? "No notebooks yet. Create one to start writing." : `Nothing here.${shelf === "deleted" ? ` Deleted notebooks can be recovered for ${RECOVERY_DAYS} days.` : ""}`}</p>}
        <ul className="covers">
          {shown?.map((n) => (
            <li key={n.id}>
              {shelf === "deleted" ? <h2>{n.title}</h2> : <h2><a href={`/n/${n.id}`} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go(`/n/${n.id}`); }}>{n.title}</a></h2>}
              <small>{n.pageCount} {n.pageCount === 1 ? "page" : "pages"}</small>
              <div className="actions">
                {shelf === "deleted" ? <button aria-label={`Recover ${n.title}`} onClick={() => void change(n, { deleted: false })}>Recover</button> : <>
                  <button aria-label={`Rename ${n.title}`} onClick={() => setOpen({ kind: "rename", notebook: n })}>Rename</button>
                  <button aria-label={`${n.archivedAt ? "Unarchive" : "Archive"} ${n.title}`} onClick={() => void change(n, { archived: !n.archivedAt })}>{n.archivedAt ? "Unarchive" : "Archive"}</button>
                  <button aria-label={`Delete ${n.title}`} onClick={() => setOpen({ kind: "delete", notebook: n })}>Delete</button>
                </>}
              </div>
            </li>
          ))}
        </ul>
      </main>
      {open?.kind === "create" && <TitleDialog title="New notebook" action="Create" onClose={() => setOpen(null)}
        onSubmit={(title) => run(async () => { const { notebook, page } = await api.createNotebook(title); go(`/n/${notebook.id}/p/${page.id}`); })} />}
      {open?.kind === "rename" && <TitleDialog title="Rename notebook" action="Rename" initial={open.notebook.title} onClose={() => setOpen(null)} onSubmit={(title) => change(open.notebook, { title })} />}
      {open?.kind === "delete" && <ConfirmDialog title={`Delete ${open.notebook.title}?`} action="Delete" onClose={() => setOpen(null)} onConfirm={() => change(open.notebook, { deleted: true })}>
        All its pages go with it. You can recover it for {RECOVERY_DAYS} days.</ConfirmDialog>}
    </div>
  );
};
