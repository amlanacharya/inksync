import { useState } from "react";
import { api, messageFor } from "./api.ts";
import { Problem } from "./ui.tsx";

export const SignIn = ({ onDone }: { onDone: () => void }) => {
  const [creating, setCreating] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (form: FormData) => {
    const [name, email, password] = ["name", "email", "password"].map((k) => String(form.get(k) ?? ""));
    setBusy(true);
    setProblem(null);
    try {
      await (creating ? api.signUp(name!, email!, password!) : api.signIn(email!, password!));
      onDone();
    } catch (error) { setProblem(messageFor(error)); } finally { setBusy(false); }
  };
  return (
    <main className="sign-in">
      <h1 className="brand">InkSync</h1>
      <p>Write naturally. Think visually. Learn together.</p>
      <form onSubmit={(e) => { e.preventDefault(); void submit(new FormData(e.currentTarget)); }}>
        <h2>{creating ? "Create your account" : "Sign in"}</h2>
        <Problem text={problem} />
        {creating && <label>Name<input name="name" autoComplete="name" required maxLength={100} /></label>}
        <label>Email<input name="email" type="email" autoComplete="email" required /></label>
        <label>Password<input name="password" type="password" autoComplete={creating ? "new-password" : "current-password"} required minLength={creating ? 10 : undefined} /></label>
        {creating && <small>At least 10 characters.</small>}
        <button className="primary" disabled={busy}>{creating ? "Create account" : "Sign in"}</button>
        <button type="button" className="link" onClick={() => { setCreating(!creating); setProblem(null); }}>{creating ? "I already have an account" : "Create an account"}</button>
      </form>
    </main>
  );
};
