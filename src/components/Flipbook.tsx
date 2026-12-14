import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { El, Magazine, Page, ghostsFor, facingRightOf, PaperSize, sizeOf, shapeOf, PAGE_W, PAGE_H } from "../lib/model";
import { PageView } from "./PageView";
import { Sound } from "../lib/sound";

// The 3D hardcover reader, ported from the travel-books site.
// Animation runs on refs (no React re-render per frame). Only the pages around the
// open spread are rendered, so phones stay smooth.

type Face = { page: Page; ghosts?: El[]; facing?: Page } | { endpaper: string } | { blank: true };
type Leaf = { type: "board" | "paper"; front: Face; back: Face };

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const DUR = 900;

const READER_SCALE: Record<PaperSize, number> = { A3: 1, A4: 0.9, A5: 0.78, A6: 0.66 };

function usePageWidth() {
  const calc = () => {
    const vw = innerWidth, vh = innerHeight;
    return Math.floor(Math.min(vw < 640 ? (vw - 32) / 2 : (vw - 120) / 2, (vh - 190) * (PAGE_W / PAGE_H)));
  };
  const [pw, setPw] = useState(calc);
  useEffect(() => {
    const on = () => setPw(calc());
    addEventListener("resize", on);
    return () => removeEventListener("resize", on);
  }, []);
  return pw;
}

export function Flipbook({ mag, urls, onCounter }: {
  mag: Magazine;
  urls: Record<string, string>;
  onCounter?: (label: string) => void;
}) {
  // a bigger paper size reads as a bigger book (gently on screen, so small books stay readable)
  shapeOf(mag);
  const fit = usePageWidth();
  const pw = Math.round(fit * (innerWidth < 640 ? 1 : READER_SCALE[sizeOf(mag)]));
  const ph = Math.round(pw * PAGE_H / PAGE_W);
  const oh = Math.max(5, Math.round(pw * 0.022));

  const leaves: Leaf[] = useMemo(() => {
    const p = mag.pages;
    const out: Leaf[] = [{ type: "board", front: { page: mag.cover }, back: { endpaper: mag.board } }];
    for (let i = 0; i < p.length; i += 2) out.push({ type: "paper", front: { page: p[i], ghosts: ghostsFor(mag, i) }, back: p[i + 1] ? { page: p[i + 1], facing: facingRightOf(mag, i + 1) } : { blank: true } });
    out.push({ type: "board", front: { endpaper: "#ffffff" }, back: { page: mag.back } });
    return out;
  }, [mag]);
  const N = leaves.length;
  const PAPER = N - 2;
  const SPREADS = PAPER + 1;

  const bookRef = useRef<HTMLDivElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);
  const edgeL = useRef<HTMLDivElement>(null);
  const edgeR = useRef<HTMLDivElement>(null);
  const leafEls = useRef<(HTMLDivElement | null)[]>([]);
  const st = useRef({
    k: 0, animating: 0,
    angle: [] as number[], busy: [] as boolean[], pending: [] as boolean[], hold: [] as boolean[], shown: [] as boolean[],
  });
  const [k, setK] = useState(0);

  const el = (i: number) => leafEls.current[i]!;
  const show = (i: number, on: boolean) => {
    const s = st.current;
    if (s.shown[i] === on) return;
    s.shown[i] = on;
    el(i).style.display = on ? "" : "none";
  };
  const setAngle = (i: number, a: number) => {
    st.current.angle[i] = a;
    const e = el(i);
    e.style.transform = `rotateY(${a}deg)`;
    const t = Math.abs(a) / 180;
    (e.children[0].lastElementChild as HTMLElement).style.opacity = t < 0.5 ? (t * 0.45).toFixed(3) : "0";
    (e.children[1].lastElementChild as HTMLElement).style.opacity = t > 0.5 ? ((1 - t) * 0.45).toFixed(3) : "0";
  };
  const restZ = useCallback(() => {
    const s = st.current;
    for (let i = 0; i < N; i++) {
      // the two hardcover boards always stay: they're the coloured rim around the open book
      show(i, i === 0 || i === N - 1 || s.busy[i] || s.pending[i] || s.hold[i] || (i >= s.k - 2 && i <= s.k + 1));
      if (s.busy[i] || s.pending[i]) continue;
      el(i).style.zIndex = String(i < s.k ? 10 + i : 10 + (N - i));
    }
  }, [N]);

  const chrome = useCallback(() => {
    const s = st.current;
    const state = s.k === 0 ? "front" : s.k === N ? "back" : "open";
    const b = bookRef.current!;
    b.dataset.state = state;
    tiltRef.current!.dataset.state = state;
    b.style.transform = state === "front" ? "translateX(-25%)" : state === "back" ? "translateX(25%)" : "none";
    const left = Math.max(0, Math.min(PAPER, s.k - 1));
    const px = (c: number) => `${Math.min(6, 0.3 + c * 0.28).toFixed(2)}px`;
    edgeL.current!.style.width = px(left);
    edgeR.current!.style.width = px(PAPER - left);
    setK(s.k);
  }, [N, PAPER]);

  const scheduleRewind = useRef<() => void>(() => {});
  const tween = useCallback((i: number, to: number, dur: number, z: number) => {
    const s = st.current;
    const from = s.angle[i] ?? 0;
    s.busy[i] = true; s.pending[i] = false; show(i, true);
    el(i).style.zIndex = String(z);
    s.animating++;
    const t0 = performance.now();
    const d = reduce ? 1 : dur * (Math.abs(to - from) / 180 || 0.3);
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / d);
      setAngle(i, from + (to - from) * ease(t));
      if (t < 1) requestAnimationFrame(step);
      else {
        s.busy[i] = false;
        s.animating--;
        if (!s.animating) s.hold.fill(false);
        if (!s.animating && s.k === N) scheduleRewind.current();
        restZ();
      }
    };
    requestAnimationFrame(step);
  }, [N, restZ]);

  const next = useCallback(() => {
    const s = st.current;
    if (s.k >= N || s.animating) return;
    const i = s.k; s.k++; chrome();
    Sound.flip(leaves[i].type, DUR); tween(i, -180, DUR, 1000);
  }, [N, chrome, tween, leaves]);
  const prev = useCallback(() => {
    const s = st.current;
    if (s.k <= 0 || s.animating) return;
    s.k--; const i = s.k; chrome();
    Sound.flip(leaves[i].type, DUR); tween(i, 0, DUR, 1000);
  }, [chrome, tween, leaves]);

  // end of the book: riffle back through every page to the cover
  useEffect(() => {
    let timer = 0;
    scheduleRewind.current = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        const s = st.current;
        if (s.k !== N || s.animating) return;
        let t = 0;
        for (let i = N - 1, j = 0; i >= 0; i--, j++) {
          const first = i === N - 1, last = i === 0;
          const dur = first || last ? 850 : 620;
          window.setTimeout(() => {
            s.k = i;
            for (const n of [i - 1, i - 2]) if (n >= 0 && !s.busy[n]) { s.pending[n] = true; show(n, true); }
            chrome();
            if (leaves[i].type === "board") Sound.flip("board", dur, 0.6);
            else if (j % 3 === 1) Sound.flip("paper", 480, 0.4);
            tween(i, 0, dur, 1000 + j);
          }, t);
          t += first ? 380 : i === 1 ? 260 : Math.max(55, 140 - j * 12);
        }
      }, 700);
    };
    return () => clearTimeout(timer);
  }, [N, chrome, tween, leaves]);

  // init / reset when the magazine changes
  useEffect(() => {
    const s = st.current;
    s.k = 0; s.animating = 0;
    s.angle = []; s.busy = []; s.pending = []; s.hold = []; s.shown = [];
    for (let i = 0; i < N; i++) setAngle(i, 0);
    restZ(); chrome();
  }, [N, restZ, chrome]);

  useEffect(() => {
    const total = k === 0 ? "Cover" : k === N ? "Back cover" : `${String(k).padStart(2, "0")} / ${SPREADS}`;
    onCounter?.(total);
  }, [k, N, SPREADS, onCounter]);

  // keys
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.isContentEditable) return;
      if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); next(); }
      if (e.key === "ArrowLeft") { e.preventDefault(); prev(); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [next, prev]);

  // drag / click
  useEffect(() => {
    const b = bookRef.current!;
    let drag: null | { side: "r" | "l"; x0: number; moved: boolean; pw: number; id: number; i?: number; p?: number; v?: number; last?: number } = null;
    const down = (e: PointerEvent) => {
      const s = st.current;
      if (s.animating || e.button !== 0) return;
      const r = b.getBoundingClientRect();
      const side = e.clientX >= r.left + r.width / 2 ? "r" : "l";
      if (side === "r" && s.k >= N) return;
      if (side === "l" && s.k <= 0) return;
      drag = { side, x0: e.clientX, moved: false, pw: r.width / 2, id: e.pointerId };
    };
    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const s = st.current;
      const dx = e.clientX - drag.x0;
      if (!drag.moved) {
        if (Math.abs(dx) < 6) return;
        drag.moved = true;
        b.setPointerCapture?.(drag.id);
        drag.i = drag.side === "r" ? s.k : s.k - 1;
        s.busy[drag.i] = true;
        el(drag.i).style.zIndex = "1000";
        if (drag.side === "r" && s.k === 0) b.style.transform = "none";
        if (drag.side === "l" && s.k === N) b.style.transform = "none";
      }
      let p = (drag.side === "r" ? -dx : dx) / (drag.pw * 1.3);
      p = Math.max(0, Math.min(1, p));
      drag.v = dx - (drag.last ?? dx); drag.last = dx; drag.p = p;
      setAngle(drag.i!, drag.side === "r" ? -180 * p : -180 + 180 * p);
    };
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null;
      const s = st.current;
      if (!d.moved) { d.side === "r" ? next() : prev(); return; }
      const commit = (d.p ?? 0) > 0.4 || (d.side === "r" ? (d.v ?? 0) < -8 : (d.v ?? 0) > 8);
      s.busy[d.i!] = false;
      if (commit) Sound.flip(leaves[d.i!].type, DUR * 0.8 * (1 - (d.p ?? 0) * 0.6), 0.85);
      if (d.side === "r") { if (commit) s.k++; chrome(); tween(d.i!, commit ? -180 : 0, DUR * 0.8, 1000); }
      else { if (commit) s.k--; chrome(); tween(d.i!, commit ? 0 : -180, DUR * 0.8, 1000); }
    };
    b.addEventListener("pointerdown", down);
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
    return () => {
      b.removeEventListener("pointerdown", down);
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
    };
  }, [N, next, prev, chrome, tween, leaves]);

  // gentle tilt toward the cursor
  useEffect(() => {
    if (!matchMedia("(hover: hover)").matches || reduce) return;
    const m = (e: PointerEvent) => {
      if (st.current.animating) return;
      const x = e.clientX / innerWidth - 0.5, y = e.clientY / innerHeight - 0.5;
      tiltRef.current!.style.transform = `rotateX(${(-y * 6).toFixed(2)}deg) rotateY(${(x * 8).toFixed(2)}deg)`;
    };
    addEventListener("pointermove", m);
    return () => removeEventListener("pointermove", m);
  }, []);

  const face = (f: Face, isBoard: boolean, side: "front" | "back") => {
    if ("page" in f) {
      const w = isBoard ? pw + oh : pw;
      return <PageView page={f.page} width={w} assets={mag.assets} urls={urls} ghosts={f.ghosts} facing={f.facing} placeholders={false} />;
    }
    if ("endpaper" in f) return <div className="fb-endpaper" style={{ background: f.endpaper }} data-side={side} />;
    return null;
  };

  return (
    <div className="fb-stage" style={{ ["--pw" as string]: `${pw}px`, ["--ph" as string]: `${ph}px`, ["--oh" as string]: `${oh}px`, ["--board" as string]: mag.board }}>
      <button className="fb-arrow" onClick={prev} disabled={k === 0} aria-label="Previous page">‹</button>
      <div className="fb-tilt" ref={tiltRef}>
        <div className="fb-book" ref={bookRef}>
          <div className="fb-shadow" />
          <div className="fb-edge l" ref={edgeL} />
          <div className="fb-edge r" ref={edgeR} />
          {leaves.map((l, i) => (
            <div key={i} className={`fb-leaf ${l.type}`} ref={(n) => { leafEls.current[i] = n; }}>
              <div className="fb-face front">{face(l.front, l.type === "board", "front")}<div className="fb-shade" /></div>
              <div className="fb-face back">{face(l.back, l.type === "board", "back")}<div className="fb-shade" /></div>
            </div>
          ))}
        </div>
      </div>
      <button className="fb-arrow" onClick={next} disabled={k === N} aria-label="Next page">›</button>
    </div>
  );
}
