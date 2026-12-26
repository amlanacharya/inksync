import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export const Dialog = ({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) => {
  const ref = useRef<HTMLDialogElement>(null);
  const label = useId();
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} aria-labelledby={label} onClose={onClose}>
      <h2 id={label}>{title}</h2>
      {children}
    </dialog>
  );
};

export const TitleDialog = ({ title, action, initial = "", onSubmit, onClose }: {
  title: string; action: string; initial?: string; onSubmit: (value: string) => Promise<void>; onClose: () => void;
}) => {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); setBusy(true); void onSubmit(value.trim()).finally(() => setBusy(false)); }}>
        <label>Title<input value={value} onChange={(e) => setValue(e.target.value)} maxLength={200} required pattern=".*\S.*" autoFocus /></label>
        <div className="actions"><button type="button" onClick={onClose}>Cancel</button><button className="primary" disabled={busy}>{action}</button></div>
      </form>
    </Dialog>
  );
};

export const ConfirmDialog = ({ title, action, onConfirm, onClose, children }: {
  title: string; action: string; onConfirm: () => Promise<void>; onClose: () => void; children: ReactNode;
}) => (
  <Dialog title={title} onClose={onClose}>
    <p>{children}</p>
    <div className="actions"><button onClick={onClose} autoFocus>Cancel</button><button className="danger" onClick={() => void onConfirm()}>{action}</button></div>
  </Dialog>
);

export const Problem = ({ text }: { text: string | null }) => (text ? <p className="problem" role="alert">{text}</p> : null);
