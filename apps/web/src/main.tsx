import "@fontsource/kalam/latin-400.css";
import "@fontsource/kalam/latin-700.css";
import "@fontsource/kalam/latin-ext-400.css";
import "@fontsource/kalam/latin-ext-700.css";
import "@fontsource/kalam/devanagari-400.css";
import "@fontsource/kalam/devanagari-700.css";
import "./styles.css";
import { lazy, StrictMode, Suspense, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { api, ApiError, messageFor } from "./api.ts";
import { Library } from "./library.tsx";
import { useRoute } from "./route.ts";
import { SignIn } from "./sign-in.tsx";
import { Problem } from "./ui.tsx";

// The editor is most of the download, so the sign-in and library screens do not wait for it.
const NotebookView = lazy(() => import("./notebook.tsx").then((m) => ({ default: m.NotebookView })));

const App = () => {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { notebookId, pageId } = useRoute();
  const check = useCallback(() => {
    setProblem(null);
    api.notebooks().then(() => setSignedIn(true), (error: ApiError) => (error.code === "not_signed_in" ? setSignedIn(false) : setProblem(messageFor(error))));
  }, []);
  useEffect(check, [check]);
  const signedOut = useCallback(() => setSignedIn(false), []);
  if (problem) return <main className="waiting"><Problem text={problem} /><button onClick={check}>Try again</button></main>;
  if (signedIn === null) return <main className="waiting"><p role="status">Loading</p></main>;
  if (!signedIn) return <SignIn onDone={() => setSignedIn(true)} />;
  return notebookId ? <Suspense fallback={<main className="waiting"><p role="status">Opening notebook</p></main>}><NotebookView key={notebookId} notebookId={notebookId} pageId={pageId} onSignedOut={signedOut} /></Suspense> : <Library onSignedOut={signedOut} />;
};

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
