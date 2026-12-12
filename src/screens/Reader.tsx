import { useCallback, useState } from "react";
import { useMagazine } from "../lib/useMagazine";
import { Flipbook } from "../components/Flipbook";
import { Sound } from "../lib/sound";
import { ConfirmButton } from "../components/ConfirmButton";
import type { Magazine } from "../lib/model";

export function Reader({ id }: { id: string }) {
  const { mag, setMag, urls, missing, flush } = useMagazine(id);
  const [counter, setCounter] = useState("Cover");
  const [soundOn, setSoundOn] = useState(Sound.on);
  const [pdf, setPdf] = useState<string | null>(null);
  const [panel, setPanel] = useState(false);
  const onCounter = useCallback((s: string) => setCounter(s), []);

  if (missing) return <div className="center-note">This magazine isn't in this browser. <a className="link" href="#/library">Your magazines</a></div>;
  if (!mag) return <div className="center-note muted">Opening…</div>;

  const busy = !!pdf && pdf.startsWith("Making");
  const download = async () => {
    if (busy) return;
    setPdf("Making PDF…");
    try {
      const lib = await import("../lib/pdf"); // loaded only when needed
      await lib.exportPdf(mag, (d, t) => setPdf(`Making PDF… ${d}/${t}`));
      setPdf(null);
    } catch (e) {
      console.error(e);
      setPdf("Couldn't make the PDF");
      setTimeout(() => setPdf(null), 3000);
    }
  };

  return (
    <div className="reader">
      <header className="top">
        <div className="top-left">
          <a className="link" href={`#/edit/${mag.id}`}>← Edit</a>
          <span className="mark">{mag.title}</span>
        </div>
        <nav className="top-right">
          {pdf && <span className="muted small">{pdf}</span>}
          <button className="link" onClick={() => setSoundOn(Sound.toggle())}>{soundOn ? "Mute" : "Sound"}</button>
          <button className="link" onClick={download} disabled={busy}>Download PDF</button>
          <button className={`btn small ${mag.share ? "shared" : ""}`} onClick={() => setPanel(!panel)}>
            {mag.share ? "Shared" : "Share"}
          </button>
        </nav>
      </header>
      {panel && <SharePanel mag={mag} onSave={(share) => { setMag((m) => ({ ...m, share })); setTimeout(flush, 0); }} onClose={() => setPanel(false)} />}
      <Flipbook mag={mag} urls={urls} onCounter={onCounter} />
      <div className="reader-counter muted">{counter}</div>
    </div>
  );
}

// ---------- share as a link ----------
function SharePanel({ mag, onSave, onClose }: {
  mag: Magazine;
  onSave: (share: Magazine["share"]) => void;
  onClose: () => void;
}) {
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const working = !!status;
  const link = mag.share ? `${location.origin}${location.pathname}#/m/${mag.share.id}` : "";
  const changedSince = mag.share && mag.updatedAt > mag.share.publishedAt + 1500;

  const explain = (e: unknown) => {
    console.error(e);
    const code = (e as { code?: string })?.code ?? "";
    if (code.startsWith("auth/")) return "Sharing isn't switched on yet: Authentication → Anonymous isn't enabled in Firebase.";
    if (code.startsWith("storage/")) return code.includes("unauthorized") ? "Sharing isn't set up yet: the Storage rules haven't been published." : "Sharing isn't set up yet: Firebase Storage isn't created.";
    if (code.includes("permission-denied")) return "Sharing isn't set up yet: the Firestore rules haven't been published.";
    if (code.includes("not-found") || code.includes("unavailable")) return "Sharing isn't set up yet: the Firestore database isn't created.";
    if (!navigator.onLine) return "You're offline. Connect to the internet to share.";
    return "Couldn't share right now. Please try again.";
  };

  const publish = async () => {
    setError(null);
    setStatus("Preparing…");
    try {
      const cloud = await import("../lib/cloud");
      const info = await cloud.publish(mag, mag.share, (d, t) => setStatus(`Uploading photos ${d}/${t}…`));
      onSave(info);
      setStatus(null);
    } catch (e) { setError(explain(e)); setStatus(null); }
  };
  const stop = async () => {
    if (!mag.share) return;
    setError(null);
    setStatus("Removing…");
    try {
      const cloud = await import("../lib/cloud");
      await cloud.unpublish(mag.share);
      onSave(undefined);
      setStatus(null);
    } catch (e) { setError(explain(e)); setStatus(null); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); } catch {
      const i = document.getElementById("share-link") as HTMLInputElement | null;
      i?.select(); document.execCommand("copy");
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  const send = () => navigator.share?.({ title: mag.title, text: `${mag.title} — a magazine made with pocket press`, url: link }).catch(() => {});

  return (
    <div className="share-panel" role="dialog" aria-label="Share">
      <div className="panel-head">
        <h4>Share a link</h4>
        <button className="panel-x" onClick={onClose} aria-label="Close">
          <svg viewBox="0 0 24 24" width="16" height="16"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
        </button>
      </div>

      {!mag.share ? (
        <>
          <p className="muted small">Anyone with the link can flip through this magazine. They can't change it.</p>
          <button className="btn small" onClick={publish} disabled={working}>{status ?? "Create link"}</button>
        </>
      ) : (
        <>
          <div className="share-link">
            <input id="share-link" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
            <button className="btn small" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
          </div>
          <div className="row">
            {"share" in navigator && <button className="chip" onClick={send}>Send…</button>}
            <a className="chip" href={link} target="_blank" rel="noreferrer">Open</a>
            <button className="chip" onClick={publish} disabled={working}>{status ?? "Update link"}</button>
          </div>
          <p className="muted small">
            {changedSince ? "You've made changes since sharing — update so people see the latest." : "Edits show on the link once you press Update link."}
          </p>
          <ConfirmButton className="link stop" label="Stop sharing" confirmLabel="Click again to stop sharing" onConfirm={stop} />
        </>
      )}
      {error && <p className="share-error small">{error}</p>}
    </div>
  );
}
