import { RECOVERY_DAYS, type Change, type History, type Item, type NotebookDetail } from "@inksync/shared";
import { useCallback, useEffect, useState } from "react";
import { api, ApiError, messageFor } from "./api.ts";
import { PageEditor, type Layout } from "./editor.tsx";
import { useLivePage, type SaveState } from "./live-page.ts";
import { go } from "./route.ts";
import { ConfirmDialog, Problem, TitleDialog } from "./ui.tsx";
import { useMyHand } from "./my-hand.ts";

const STATES: Record<SaveState, string> = {
  opening: "Opening", saved: "Saved", saving: "Saving", reconnecting: "Reconnecting", unsaved: "Not saved yet",
  closed: "Page closed", denied: "No access", outdated: "Update needed",
};
const EXPLAIN: Partial<Record<SaveState, string>> = {
  unsaved: "The connection was lost. Keep this tab open: your latest edits are only here and will be saved when it returns.",
  closed: "This page was deleted. Recover it from the page list to keep writing.",
  denied: "You no longer have access to this page. Sign in again if your session ended.",
  outdated: "InkSync was updated. Reload to keep writing.",
};

const OpenPage = ({ page, notebookId, font, layout }: { page: Item; notebookId: string; font: string; layout: Layout }) => {
  const live = useLivePage(page.id);
  const state = live?.state ?? "opening";
  return (
    <section className={`page font-${font}`} aria-label={page.title}>
      <p className={`save-state ${state}`} role="status">{STATES[state]}</p>
      {EXPLAIN[state] && <p className="notice" role="alert">{EXPLAIN[state]} {state === "outdated" && <button onClick={() => location.reload()}>Reload</button>}</p>}
      {live?.ready && <PageEditor document={live.document} notebookId={notebookId} layout={layout} title={page.title} editable={!["closed", "denied", "outdated"].includes(state)} />}
    </section>
  );
};

// Says whether the latest changes are in the notebook's Git history yet.
const HistoryState = ({ notebookId }: { notebookId: string }) => {
  const [history, setHistory] = useState<History | null>(null);
  useEffect(() => {
    const read = () => { void api.history(notebookId).then(setHistory, () => setHistory(null)); };
    read();
    const timer = setInterval(read, 5_000);
    return () => clearInterval(timer);
  }, [notebookId]);
  if (!history) return null;
  const text = history.problem ? "History problem" : history.pending ? "History pending" : "In history";
  return <small className="history" title={history.problem ?? (history.committedAt ? `Last commit ${new Date(history.committedAt).toLocaleString()}` : undefined)}>{text}</small>;
};

type Open = "create" | "rename" | "delete" | null;

export const NotebookView = ({ notebookId, pageId, onSignedOut }: { notebookId: string; pageId: string | undefined; onSignedOut: () => void }) => {
  const [notebook, setNotebook] = useState<NotebookDetail | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const [listShown, setListShown] = useState(false);
  const [font, setFont] = useState(() => localStorage.getItem("inksync.font") ?? "hand");

  const myHand = useMyHand();
  const [layout, setLayout] = useState<Layout>(() => (localStorage.getItem("inksync.layout") === "pages" ? "pages" : "continuous"));

  const run = useCallback(async (work: () => Promise<unknown>, after?: () => void) => {
    try {
      setProblem(null);
      await work();
      setNotebook(await api.notebook(notebookId));
      after?.();
    } catch (error) {
      if ((error as ApiError).code === "not_signed_in") onSignedOut();
      setProblem(messageFor(error));
    } finally { setOpen(null); }
  }, [notebookId, onSignedOut]);
  useEffect(() => { void run(async () => {}); }, [run]);

  const pages = notebook?.pages ?? [];
  const current = pages.filter((p) => !p.archivedAt && !p.deletedAt);
  const page = pages.find((p) => p.id === pageId && !p.deletedAt);
  const show = (id: string, options = {}) => { setListShown(false); go(`/n/${notebookId}/p/${id}`, options); };
  useEffect(() => {
    if (notebook && !page && current[0]) show(current[0].id, { replace: true });
    if (notebook) document.title = page ? `${page.title} · ${notebook.title}` : notebook.title;
  });

  const change = (id: string, c: Change) => run(() => api.changePage(id, c));
  // A page can be opened only once the reloaded list contains it.
  const addPage = (title: string) => { let id = ""; return run(async () => { ({ id } = await api.createPage(notebookId, title)); }, () => show(id)); };
  // Each font button switches its font on, or goes back to the standard handwriting.
  const toggleFont = (choice: "mine" | "readable") => { const next = font === choice ? "hand" : choice; localStorage.setItem("inksync.font", next); setFont(next); };
  const toggleLayout = () => { const next = layout === "pages" ? "continuous" : "pages"; localStorage.setItem("inksync.layout", next); setLayout(next); };
  const others = (title: string, items: Item[], action: string, c: Change) => items.length > 0 && (
    <details><summary>{title} ({items.length})</summary>
      <ul>{items.map((p) => <li key={p.id}><span>{p.title}</span><button aria-label={`${action} ${p.title}`} onClick={() => void change(p.id, c)}>{action}</button></li>)}</ul>
    </details>
  );

  if (!notebook) return <main className="waiting">{problem ? <><Problem text={problem} /><button onClick={() => go("/")}>Back to notebooks</button></> : <p role="status">Opening notebook</p>}</main>;
  return (
    <div className="notebook">
      <header>
        <button onClick={() => go("/")}>Notebooks</button>
        <h1>{notebook.title}</h1>
        <button className="pages-button" aria-expanded={listShown} aria-controls="pages" onClick={() => setListShown(!listShown)}>Pages</button>
        <HistoryState notebookId={notebookId} />
        <a className="button" href={`/api/notebooks/${notebookId}/export`} download={`${notebook.title}.zip`} aria-label="Export notebook">Export</a>
        <button aria-label="Page view" aria-pressed={layout === "pages"} onClick={toggleLayout}>Sheets</button>
        {myHand && <button aria-pressed={font === "mine"} onClick={() => toggleFont("mine")}>My hand</button>}
        <button aria-label="Readable font" title="Readable font" aria-pressed={font === "readable"} onClick={() => toggleFont("readable")}>Aa</button>
      </header>
      <nav id="pages" aria-label="Pages" className={listShown ? "shown" : ""}>
        <ol>{current.map((p) => (
          <li key={p.id}><a href={`/n/${notebookId}/p/${p.id}`} aria-current={p.id === pageId ? "page" : undefined} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); show(p.id); }}>{p.title}</a></li>
        ))}</ol>
        <button onClick={() => setOpen("create")}>Add page</button>
        {others("Archived", pages.filter((p) => p.archivedAt && !p.deletedAt), "Unarchive", { archived: false })}
        {others("Deleted", pages.filter((p) => p.deletedAt), "Recover", { deleted: false })}
      </nav>
      <main>
        <Problem text={problem} />
        {page ? <>
          <div className="page-head">
            <h2>{page.title}</h2>
            <div className="actions">
              <button onClick={() => setOpen("rename")}>Rename page</button>
              <button onClick={() => void change(page.id, { archived: !page.archivedAt })}>{page.archivedAt ? "Unarchive page" : "Archive page"}</button>
              <button onClick={() => setOpen("delete")}>Delete page</button>
            </div>
          </div>
          <OpenPage key={page.id} page={page} notebookId={notebookId} font={font} layout={layout} />
        </> : <p className="empty">This notebook has no open pages. Add one to start writing.</p>}
      </main>
      {open === "create" && <TitleDialog title="Add page" action="Add" onClose={() => setOpen(null)} onSubmit={(title) => addPage(title)} />}
      {open === "rename" && page && <TitleDialog title="Rename page" action="Rename" initial={page.title} onClose={() => setOpen(null)} onSubmit={(title) => change(page.id, { title })} />}
      {open === "delete" && page && <ConfirmDialog title={`Delete ${page.title}?`} action="Delete" onClose={() => setOpen(null)} onConfirm={() => change(page.id, { deleted: true })}>
        You can recover it from the page list for {RECOVERY_DAYS} days.</ConfirmDialog>}
    </div>
  );
};
