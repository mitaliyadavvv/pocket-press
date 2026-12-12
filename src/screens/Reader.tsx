import { useCallback, useState } from "react";
import { useMagazine } from "../lib/useMagazine";
import { Flipbook } from "../components/Flipbook";
import { Sound } from "../lib/sound";

export function Reader({ id }: { id: string }) {
  const { mag, urls, missing } = useMagazine(id);
  const [counter, setCounter] = useState("Cover");
  const [soundOn, setSoundOn] = useState(Sound.on);
  const [pdf, setPdf] = useState<string | null>(null);
  const onCounter = useCallback((s: string) => setCounter(s), []);

  if (missing) return <div className="center-note">This magazine isn't in this browser. <a className="link" href="#/library">Your magazines</a></div>;
  if (!mag) return <div className="center-note muted">Opening…</div>;

  const busy = !!pdf && pdf.startsWith("Making");
  const run = async (kind: "download" | "share") => {
    if (busy) return;
    setPdf("Making PDF…");
    try {
      const lib = await import("../lib/pdf"); // loaded only when needed
      const progress = (d: number, t: number) => setPdf(`Making PDF… ${d}/${t}`);
      if (kind === "download") { await lib.exportPdf(mag, progress); setPdf(null); return; }
      const r = await lib.sharePdf(mag, progress);
      setPdf(r === "downloaded" ? "Sharing isn't available here, so the PDF was downloaded" : null);
      if (r === "downloaded") setTimeout(() => setPdf(null), 4000);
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
          <button className="link" onClick={() => run("download")} disabled={busy}>Download PDF</button>
          <button className="btn small" onClick={() => run("share")} disabled={busy}>Share</button>
        </nav>
      </header>
      <Flipbook mag={mag} urls={urls} onCounter={onCounter} />
      <div className="reader-counter muted">{counter}</div>
    </div>
  );
}
