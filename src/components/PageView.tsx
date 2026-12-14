import { CSSProperties, useEffect, useRef, useState } from "react";
import { Asset, BoxEl, El, ImageEl, Page, PAGE_H, PAGE_W, TextEl, fontCss, GRID, COL_W, ROW_H, SNAP_X, SNAP_Y } from "../lib/model";
import { imageView } from "../lib/store";

export type EditHooks = {
  selected?: string | null;
  editing?: string | null;                 // text being typed into
  onSelect?: (id: string | null) => void;
  onEdit?: (id: string | null) => void;
  onPickPhoto?: (elId: string) => void;
  onDropPhoto?: (elId: string, file: File) => void;
  onChange?: (elId: string, patch: Partial<El>) => void;
  onDelete?: (elId: string) => void;
  snap?: boolean;                          // snap moved pieces to the layout grid
};

type Props = {
  page: Page;
  width: number;                    // rendered width in CSS px
  assets: Record<string, Asset>;
  urls: Record<string, string>;
  edit?: EditHooks;
  ghosts?: El[];                    // the facing left page's elements that cross the spine
  ghostEdit?: EditHooks;
  facing?: Page;                    // the facing right page (for cut-out frames on a left page)
  placeholders?: boolean;           // grey boxes for empty photo frames
  guides?: boolean;                 // show the 5×5 margin grid
  className?: string;
};

export function PageView({ page, width, assets, urls, edit, ghosts, ghostEdit, facing, placeholders = true, guides, className }: Props) {
  const s = width / PAGE_W;
  const render = (el: El, hooks?: EditHooks) =>
    el.kind === "image" ? (
      <ImageFrame key={el.id} el={el} assets={assets} urls={urls} facing={facing}
        scale={s} edit={hooks} placeholders={placeholders} />
    ) : (
      <Movable key={el.id} el={el} scale={s} edit={hooks} />
    );
  return (
    <div
      className={`pv ${className ?? ""}`}
      style={{ width, height: PAGE_H * s, background: page.bg }}
      onPointerDown={edit ? (e) => { if (e.target === e.currentTarget) { edit.onSelect?.(null); edit.onEdit?.(null); } } : undefined}
    >
      <div className="pv-inner" style={{ width: PAGE_W, height: PAGE_H, transform: `scale(${s})` }}>
        {ghosts?.map((g) => render(g, ghostEdit))}
        {page.els.map((el) => render(el, edit))}
        {guides && <Guides />}
      </div>
    </div>
  );
}

const pos = (el: El): CSSProperties => ({ left: el.x, top: el.y, width: el.w, height: el.h });

// the layout grid, drawn as soft bands like Figma's layout grid (never printed)
function Guides() {
  const cols = Array.from({ length: GRID.cols }, (_, i) => GRID.margin + i * (COL_W + GRID.gutter));
  const rows = Array.from({ length: GRID.rows }, (_, i) => GRID.margin + i * (ROW_H + GRID.gutter));
  return (
    <div className="pv-guides" aria-hidden="true">
      {cols.map((x) => <span key={`c${x}`} className="g-col" style={{ left: x, width: COL_W }} />)}
      {rows.map((y) => <span key={`r${y}`} className="g-row" style={{ top: y, height: ROW_H }} />)}
      <span className="g-margin" style={{ inset: GRID.margin }} />
    </div>
  );
}

// Smart guides: the page centre and the four margins always attract a dragged piece;
// with the margin grid on, every column and row edge does too.
const SNAP = 7; // pt
// page centre and margins (functions: the page shape changes with the magazine)
const alwaysX = () => [PAGE_W / 2, GRID.margin, PAGE_W - GRID.margin];
const alwaysY = () => [PAGE_H / 2, GRID.margin, PAGE_H - GRID.margin];
function snapAxis(start: number, size: number, lines: number[]): { pos: number; line: number | null } {
  let best = 0, dist = Infinity, line: number | null = null;
  for (const edge of [start, start + size / 2, start + size]) {
    for (const l of lines) {
      const d = l - edge;
      if (Math.abs(d) < Math.abs(dist)) { dist = d; best = d; line = l; }
    }
  }
  return Math.abs(dist) <= SNAP ? { pos: start + best, line } : { pos: start, line: null };
}
function snapEdge(edge: number, lines: number[]): { pos: number; line: number | null } {
  let best = edge, dist = Infinity, line: number | null = null;
  for (const l of lines) if (Math.abs(l - edge) < dist) { dist = Math.abs(l - edge); best = l; line = l; }
  return dist <= SNAP ? { pos: best, line } : { pos: edge, line: null };
}
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

// ---------- photo frame: drag the photo inside to choose the crop ----------
function ImageFrame({ el, assets, urls, facing, scale, edit, placeholders }: {
  el: ImageEl; assets: Record<string, Asset>; urls: Record<string, string>; facing?: Page;
  scale: number; edit?: EditHooks; placeholders: boolean;
}) {
  const drag = useRef<{ x: number; y: number; fx: number; fy: number } | null>(null);
  const sel = edit?.selected === el.id;
  const view = imageView(el, assets, facing);
  const url = view.asset ? urls[view.asset] : undefined;
  // a cut-out follows the photo on the facing page, so it isn't dragged itself
  const place = view.cut ? null : view.place ?? null;

  const onPointerDown = (e: React.PointerEvent) => {
    if (!edit) return;
    e.stopPropagation();
    edit.onSelect?.(el.id);
    edit.onEdit?.(null);
    if (!place) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, fx: el.fx, fy: el.fy };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !place || !edit?.onChange) return;
    const dx = (e.clientX - d.x) / scale, dy = (e.clientY - d.y) / scale;
    const spareX = place.w - el.w, spareY = place.h - el.h;
    edit.onChange(el.id, {
      fx: spareX > 0 ? clamp01(d.fx - dx / spareX) : 0.5,
      fy: spareY > 0 ? clamp01(d.fy - dy / spareY) : 0.5,
    });
  };

  return (
    <div
      className={`pv-img ${sel ? "sel" : ""} ${edit ? "editable" : ""} ${!url && placeholders ? "empty" : ""} ${view.cut ? "cut" : ""}`}
      style={{ left: view.x, top: view.y, width: view.w, height: view.h }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={() => { drag.current = null; }}
      onDoubleClick={edit ? () => edit.onPickPhoto?.(el.id) : undefined}
      onClick={edit && !url ? () => edit.onPickPhoto?.(el.id) : undefined}
      onDragOver={edit ? (e) => { e.preventDefault(); e.currentTarget.classList.add("drop"); } : undefined}
      onDragLeave={edit ? (e) => e.currentTarget.classList.remove("drop") : undefined}
      onDrop={edit ? (e) => {
        e.preventDefault(); e.currentTarget.classList.remove("drop");
        const f = e.dataTransfer.files?.[0];
        if (f && f.type.startsWith("image/")) edit.onDropPhoto?.(el.id, f);
      } : undefined}
    >
      {url && view.place ? (
        <img src={url} alt="" draggable={false} style={{ left: view.place.x, top: view.place.y, width: view.place.w, height: view.place.h }} />
      ) : placeholders && edit ? (
        <span className="pv-add" style={{ fontSize: 11 / scale }}>{view.cut ? "cut-out of the next page's photo" : "+ photo"}</span>
      ) : null}
    </div>
  );
}

// ---------- text and colour blocks: drag to move, corner handle to resize ----------
function Movable({ el, scale, edit }: { el: TextEl | BoxEl; scale: number; edit?: EditHooks }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: "move" | "size"; x: number; y: number; ox: number; oy: number; ow: number; oh: number } | null>(null);
  const sel = edit?.selected === el.id;
  const editing = el.kind === "text" && edit?.editing === el.id;
  const [lines, setLines] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });

  // entering typing mode (double-click, Enter, "Edit words", a new box): focus and select the words
  useEffect(() => {
    if (!editing) return;
    const n = ref.current;
    if (!n) return;
    n.focus();
    const r = document.createRange();
    r.selectNodeContents(n);
    const sl = getSelection();
    sl?.removeAllRanges();
    sl?.addRange(r);
  }, [editing]);

  const start = (mode: "move" | "size") => (e: React.PointerEvent) => {
    if (!edit || editing) return;
    e.stopPropagation();
    edit.onSelect?.(el.id);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag.current = { mode, x: e.clientX, y: e.clientY, ox: el.x, oy: el.y, ow: el.w, oh: el.h };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !edit?.onChange) return;
    const dx = (e.clientX - d.x) / scale, dy = (e.clientY - d.y) / scale;
    const lx = edit.snap ? SNAP_X : alwaysX(), ly = edit.snap ? SNAP_Y : alwaysY();
    if (d.mode === "move") {
      const sx = snapAxis(d.ox + dx, d.ow, lx);
      const sy = snapAxis(Math.max(-d.oh + 10, Math.min(PAGE_H - 10, d.oy + dy)), d.oh, ly);
      setLines({ x: sx.line, y: sy.line });
      edit.onChange(el.id, { x: Math.round(sx.pos * 2) / 2, y: Math.round(sy.pos * 2) / 2 });
    } else {
      const sr = snapEdge(d.ox + d.ow + dx, lx), sb = snapEdge(d.oy + d.oh + dy, ly);
      setLines({ x: sr.line, y: sb.line });
      edit.onChange(el.id, { w: Math.max(24, Math.round(sr.pos - d.ox)), h: Math.max(12, Math.round(sb.pos - d.oy)) });
    }
  };
  const end = () => { drag.current = null; setLines({ x: null, y: null }); };
  // the line(s) the piece is locked to while dragging, Figma-style
  const guideLines = (
    <>
      {lines.x !== null && <span className={`pv-snap v ${lines.x === PAGE_W / 2 ? "centre" : ""}`} style={{ left: lines.x, width: 1.5 / scale }} />}
      {lines.y !== null && <span className={`pv-snap h ${lines.y === PAGE_H / 2 ? "centre" : ""}`} style={{ top: lines.y, height: 1.5 / scale }} />}
    </>
  );

  const handle = edit && sel && !editing ? (
    <>
      <span className="pv-handle" style={{ width: 12 / scale, height: 12 / scale, right: -6 / scale, bottom: -6 / scale }}
        onPointerDown={start("size")} onPointerMove={move} onPointerUp={end} />
      {/* delete, on the box's top-right corner */}
      <button className="pv-del" aria-label="Delete" title="Delete (or press Delete)"
        style={{ width: 22 / scale, height: 22 / scale, right: -11 / scale, top: -11 / scale }}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); edit.onDelete?.(el.id); }}>
        <svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M8 8l8 8M16 8l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
      </button>
    </>
  ) : null;

  if (el.kind === "box") {
    return (
      <>
        <div className={`pv-box ${sel ? "sel" : ""} ${edit ? "editable" : ""}`} style={{ ...pos(el), background: el.color }}
          onPointerDown={start("move")} onPointerMove={move} onPointerUp={end}>
          {handle}
        </div>
        {guideLines}
      </>
    );
  }

  const style: CSSProperties = {
    ...pos(el),
    fontFamily: fontCss(el.font), fontSize: el.size, fontWeight: el.weight, color: el.color,
    textAlign: el.align, lineHeight: el.leading,
    justifyContent: el.valign === "top" ? "flex-start" : el.valign === "middle" ? "center" : "flex-end",
  };
  return (
    <>
    {guideLines}
    <div className={`pv-text ${sel ? "sel" : ""} ${editing ? "typing" : ""} ${edit ? "editable" : ""}`} style={style}
      onPointerDown={start("move")} onPointerMove={move} onPointerUp={end}
      onDoubleClick={edit ? (e) => {
        e.stopPropagation();
        edit.onSelect?.(el.id);
        edit.onEdit?.(el.id);
      } : undefined}>
      <div
        key={el.text /* remount after edits so React and contentEditable never fight */}
        ref={ref}
        className="pv-text-body"
        contentEditable={editing}
        suppressContentEditableWarning
        spellCheck={false}
        onBlur={edit ? () => {
          const t = ref.current?.innerText.replace(/\n$/, "") ?? "";
          if (t !== el.text) edit.onChange?.(el.id, { text: t });
          edit.onEdit?.(null);
        } : undefined}
        onKeyDown={(e) => { if (e.key === "Escape") (e.target as HTMLElement).blur(); }}
      >
        {el.text}
      </div>
      {handle}
    </div>
    </>
  );
}
