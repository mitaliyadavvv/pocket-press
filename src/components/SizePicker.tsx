import { useEffect, useState } from "react";
import { PAPER, PaperSize, SIZES } from "../lib/model";
import { go } from "../lib/router";
import { newMagazine, saveMag } from "../lib/store";

// Asked when starting a magazine: which paper size. The four sizes are drawn to scale.
export function SizePicker({ onClose }: { onClose: () => void }) {
  const [pick, setPick] = useState<PaperSize>("A4");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose]);

  const start = async () => {
    setBusy(true);
    const m = newMagazine(undefined, pick);
    await saveMag(m);
    go(`edit/${m.id}`);
  };

  const big = PAPER.A3.h;
  return (
    <div className="sz-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sz-sheet" role="dialog" aria-label="Choose a paper size">
        <button className="sz-x" aria-label="Close" onClick={onClose}>×</button>
        <h2>What size is your magazine?</h2>
        <p className="sz-sub">Every layout fits every size, and you can switch later from the editor.</p>
        <div className="sz-row">
          {SIZES.map((s) => (
            <button key={s} className={`sz-opt ${pick === s ? "on" : ""}`} onClick={() => setPick(s)} onDoubleClick={start}>
              <span className="sz-paper-box">
                <span className="sz-paper" style={{ height: `${(PAPER[s].h / big) * 100}%` }}>{s}</span>
              </span>
              <span className="sz-name">{PAPER[s].note}</span>
              <small>{PAPER[s].mm}</small>
            </button>
          ))}
        </div>
        <button className="btn" disabled={busy} onClick={start}>Start {pick} magazine</button>
      </div>
    </div>
  );
}
