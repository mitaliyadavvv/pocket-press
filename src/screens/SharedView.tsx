import { useCallback, useEffect, useState } from "react";
import { Flipbook } from "../components/Flipbook";
import { Sound } from "../lib/sound";
import type { SharedMagazine } from "../lib/cloud";

// What someone sees when they open a shared link: just the book.
export function SharedView({ id }: { id: string }) {
  const [data, setData] = useState<SharedMagazine | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [counter, setCounter] = useState("Cover");
  const [soundOn, setSoundOn] = useState(Sound.on);
  const onCounter = useCallback((s: string) => setCounter(s), []);

  useEffect(() => {
    let alive = true;
    // never hang on "Opening…" (bad connection, or sharing not set up)
    const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 15000));
    Promise.race([import("../lib/cloud").then((c) => c.loadShared(id)), timeout])
      .then((d) => { if (!alive) return; if (d) { setData(d); setState("ready"); document.title = `${d.mag.title} · pocket press`; } else setState("missing"); })
      .catch((e) => { console.error(e); if (alive) setState("error"); });
    return () => { alive = false; };
  }, [id]);

  if (state === "loading") return <div className="center-note muted">Opening…</div>;
  if (state !== "ready" || !data) {
    return (
      <div className="center-note">
        <p>{state === "missing" ? "This magazine isn't shared any more." : "Couldn't open this magazine. Check your connection and try again."}</p>
        <a className="link" href="#/">Make your own with pocket press →</a>
      </div>
    );
  }

  return (
    <div className="reader">
      <header className="top">
        <div className="top-left">
          <span className="mark">{data.mag.title}</span>
        </div>
        <nav className="top-right">
          <button className="link" onClick={() => setSoundOn(Sound.toggle())}>{soundOn ? "Mute" : "Sound"}</button>
          <a className="link" href="#/">Make your own →</a>
        </nav>
      </header>
      <Flipbook mag={data.mag} urls={data.photos} onCounter={onCounter} />
      <div className="reader-counter muted">{counter}</div>
    </div>
  );
}
