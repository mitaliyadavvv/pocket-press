import { useEffect, useState } from "react";
import { Orientation, PAPER, PaperSize, SIZES, paperOf } from "../lib/model";
import { go } from "../lib/router";
import { newMagazine, saveMag } from "../lib/store";

const WIDE_NOTE: Record<PaperSize, string> = { A3: "Big picture book", A4: "Photo album", A5: "Instruction book", A6: "Postcard book" };

// Asked when starting a magazine: which paper size. The four sizes are drawn to scale.
export function SizePicker({ onClose }: { onClose: () => void }) {
  const [pick, setPick] = useState<PaperSize>("A4");
  const [turn, setTurn] = useState<Orientation>("portrait");
  const wide = turn === "landscape";
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose]);

  const start = async () => {
    setBusy(true);
    const m = newMagazine(undefined, pick, turn);
    await saveMag(m);
    go(`edit/${m.id}`);
  };

  const big = PAPER.A3.h;
  return (
    <div className="sz-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sz-sheet" role="dialog" aria-label="Choose a paper size">
        <button className="sz-x" aria-label="Close" onClick={onClose}>×</button>
        <h2>What size is your magazine?</h2>
        <p className="sz-sub">Every layout fits every size. You can switch size later, but not the shape.</p>
        <div className="sz-turn" role="radiogroup" aria-label="Shape">
          {(["portrait", "landscape"] as const).map((o) => (
            <button key={o} role="radio" aria-checked={turn === o} className={turn === o ? "on" : ""} onClick={() => setTurn(o)}>
              <span className={`sz-glyph ${o}`} />{o === "portrait" ? "Portrait" : "Landscape"}
            </button>
          ))}
        </div>
        <div className={`sz-row ${wide ? "wide" : ""}`}>
          {SIZES.map((s) => (
            <button key={s} className={`sz-opt ${pick === s ? "on" : ""}`} onClick={() => setPick(s)} onDoubleClick={start}>
              <span className="sz-paper-box">
                <span className="sz-paper" style={wide ? { width: `${(PAPER[s].h / big) * 100}%` } : { height: `${(PAPER[s].h / big) * 100}%` }}>{s}</span>
              </span>
              <span className="sz-name">{wide ? WIDE_NOTE[s] : PAPER[s].note}</span>
              <small>{paperOf({ size: s, orientation: turn }).mm}</small>
            </button>
          ))}
        </div>
        <button className="btn" disabled={busy} onClick={start}>Start {pick}{wide ? " landscape" : ""} magazine</button>
      </div>
    </div>
  );
}
