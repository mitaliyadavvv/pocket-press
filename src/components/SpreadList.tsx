import { ReactNode, useEffect, useRef, useState } from "react";

// The strip of spreads on the left. Click to open a spread; press and hold one, then
// drag it up or down to move it — the others slide apart to make room.
type Props = {
  count: number;
  current: number;
  movable: (i: number) => boolean;
  renderThumb: (i: number) => ReactNode;
  onPick: (i: number) => void;
  onMove: (from: number, to: number) => void;
  deletable?: (i: number) => boolean;
  onDelete?: (i: number) => void;
  footer?: ReactNode;
};

const HOLD_MS = 280;

export function SpreadList({ count, current, movable, renderThumb, onPick, onMove, deletable, onDelete, footer }: Props) {
  // hover a spread to reveal a × in its corner: first click arms it, second deletes
  const [armed, setArmed] = useState<number | null>(null);
  const listRef = useRef<HTMLElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const press = useRef<{ i: number; x: number; y: number; timer: number; id: number } | null>(null);
  const geo = useRef<{ axis: "x" | "y"; centers: number[]; step: number; start: number; scroll0: number }>();
  const justDragged = useRef(false);
  // once a spread is held, the strip must stop scrolling under the finger (phones):
  // a non-passive touchmove that cancels the browser's pan while `held` is on
  const held = useRef(false);
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const stop = (e: TouchEvent) => { if (held.current && e.cancelable) e.preventDefault(); };
    list.addEventListener("touchmove", stop, { passive: false });
    return () => list.removeEventListener("touchmove", stop);
  }, []);
  const [drag, setDrag] = useState<{ from: number; to: number; delta: number } | null>(null);

  const movables = Array.from({ length: count }, (_, i) => i).filter(movable);
  const minM = movables[0] ?? -1, maxM = movables[movables.length - 1] ?? -1;

  const scrollPos = (axis: "x" | "y") => (axis === "y" ? listRef.current!.scrollTop : listRef.current!.scrollLeft);

  const begin = (i: number, p: { x: number; y: number }) => {
    const list = listRef.current!;
    const axis = getComputedStyle(list).flexDirection.startsWith("row") ? "x" : "y";
    const rects = items.current.map((el) => el?.getBoundingClientRect());
    const centers = rects.map((r) => (r ? (axis === "y" ? r.top + r.height / 2 : r.left + r.width / 2) : 0));
    const a = rects[i]!, b = rects[i + 1] ?? rects[i - 1]!;
    const step = Math.abs(axis === "y" ? b.top - a.top : b.left - a.left);
    geo.current = { axis, centers, step, start: axis === "y" ? p.y : p.x, scroll0: scrollPos(axis) };
    held.current = true;
    setDrag({ from: i, to: i, delta: 0 });
    navigator.vibrate?.(10);
  };

  const onPointerDown = (i: number) => (e: React.PointerEvent) => {
    if (!movable(i) || e.button !== 0) return;
    const id = e.pointerId;
    const pt = { x: e.clientX, y: e.clientY };
    const target = e.currentTarget as HTMLElement;
    press.current = {
      i, ...pt, id,
      timer: window.setTimeout(() => {
        try { target.setPointerCapture(id); } catch { /* pointer already gone */ }
        begin(i, pt);
      }, HOLD_MS),
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const pr = press.current;
    if (!pr) return;
    if (!drag) {
      // moved before the hold finished: it's a scroll or a click, not a drag
      if (Math.hypot(e.clientX - pr.x, e.clientY - pr.y) > 8) { clearTimeout(pr.timer); press.current = null; }
      return;
    }
    const g = geo.current!;
    const list = listRef.current!;
    const pos = g.axis === "y" ? e.clientY : e.clientX;
    // nudge the list along when dragging near its edges
    const lr = list.getBoundingClientRect();
    const near = g.axis === "y" ? [lr.top, lr.bottom] : [lr.left, lr.right];
    if (pos < near[0] + 40) g.axis === "y" ? (list.scrollTop -= 10) : (list.scrollLeft -= 10);
    if (pos > near[1] - 40) g.axis === "y" ? (list.scrollTop += 10) : (list.scrollLeft += 10);
    const delta = pos - g.start + (scrollPos(g.axis) - g.scroll0);
    const c = g.centers[drag.from] + delta;
    let to = drag.from, best = Infinity;
    for (const j of movables) {
      const d = Math.abs(g.centers[j] - c);
      if (d < best) { best = d; to = j; }
    }
    to = Math.max(minM, Math.min(maxM, to));
    setDrag({ from: drag.from, to, delta });
  };

  const finish = () => {
    const pr = press.current;
    if (pr) clearTimeout(pr.timer);
    press.current = null;
    held.current = false;
    if (drag) {
      justDragged.current = true;
      if (drag.to !== drag.from) onMove(drag.from, drag.to);
      setDrag(null);
    }
  };

  const shiftFor = (j: number) => {
    if (!drag || !geo.current || j === drag.from || !movable(j)) return 0;
    const { from, to } = drag, s = geo.current.step;
    if (from < to && j > from && j <= to) return -s;
    if (to < from && j >= to && j < from) return s;
    return 0;
  };

  return (
    <aside className={`ed-spreads ${drag ? "dragging" : ""}`} ref={listRef}>
      {Array.from({ length: count }, (_, i) => {
        const isDragged = drag?.from === i;
        const offset = isDragged ? drag!.delta : shiftFor(i);
        const axis = geo.current?.axis ?? "y";
        return (
          <button
            key={i}
            ref={(n) => { items.current[i] = n; }}
            className={`ed-thumb ${i === current ? "on" : ""} ${isDragged ? "lifted" : ""} ${movable(i) ? "movable" : ""}`}
            style={offset ? { transform: axis === "y" ? `translateY(${offset}px)` : `translateX(${offset}px)` } : undefined}
            onPointerDown={onPointerDown(i)}
            onPointerMove={onPointerMove}
            onPointerUp={finish}
            onPointerCancel={finish}
            onPointerLeave={() => armed === i && setArmed(null)}
            onContextMenu={(e) => movable(i) && e.preventDefault()}
            onClick={() => { if (justDragged.current) { justDragged.current = false; return; } onPick(i); }}
            title={movable(i) ? "Click to open · press and hold to move" : undefined}
          >
            {renderThumb(i)}
            {deletable?.(i) && onDelete && !drag && (
              <span
                role="button" tabIndex={0}
                className={`ed-thumb-x ${armed === i ? "armed" : ""}`}
                aria-label={armed === i ? "Click again to delete these pages" : "Delete these pages"}
                title={armed === i ? "Click again to delete" : "Delete these pages"}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  if (armed === i) { setArmed(null); onDelete(i); } else setArmed(i);
                }}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLElement).click(); } }}
              >
                {armed === i ? "Delete" : "×"}
              </span>
            )}
          </button>
        );
      })}
      {footer}
    </aside>
  );
}
