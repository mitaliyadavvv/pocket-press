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

  const download = async () => {
    setPdf("Making PDF…");
    try { const { exportPdf } = await import("../lib/pdf"); // loaded only when needed
      await exportPdf(mag, (d, t) => setPdf(`Making PDF… ${d}/${t}`)); setPdf(null); }
    catch (e) { console.error(e); setPdf("Couldn't make the PDF"); setTimeout(() => setPdf(null), 3000); }
  };

  return (
    <div className="reader">
      <header className="top">
        <div className="top-left">
          <a className="link" href={`#/edit/${mag.id}`}>← Edit</a>
          <span className="mark">{mag.title}</span>
        </div>
        <nav className="top-right">
          <button className="link" onClick={download}>{pdf ?? "Download PDF"}</button>
          <button className="link" onClick={() => setSoundOn(Sound.toggle())}>{soundOn ? "Mute" : "Sound"}</button>
        </nav>
      </header>
      <Flipbook mag={mag} urls={urls} onCounter={onCounter} />
      <div className="reader-counter muted">{counter}</div>
    </div>
  );
}
