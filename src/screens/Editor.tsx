import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { go } from "../lib/router";
import { useMagazine } from "../lib/useMagazine";
import {
  GRID, BoxEl, El, FONTS, ImageEl, Magazine, Page, PALETTE, Slot, Spread, TextEl, isDark, pageAt, spreadsOf, ghostsFor, facingRightOf, PAGE_H, PAGE_W,
} from "../lib/model";
import { TEMPLATES, SPREAD_TEMPLATES, Template, SpreadTemplate, applyTemplate, applySpreadTemplate, newPage, freeText, revertPage, revertSpread } from "../lib/templates";
import { importPhoto } from "../lib/store";
import { PageView, EditHooks } from "../components/PageView";
import { ConfirmButton } from "../components/ConfirmButton";
import { SpreadList } from "../components/SpreadList";
import { DownloadMenu } from "../components/DownloadMenu";
import { PaperSize, SIZES as PAPER_SIZES, shapeOf, orientationOf, paperOf } from "../lib/model";

type Side = "left" | "right" | "single";

// ---------- helpers to read / write a page in the magazine ----------
function withPage(m: Magazine, s: Slot, fn: (p: Page) => Page): Magazine {
  if (s.kind === "cover") return { ...m, cover: fn(m.cover) };
  if (s.kind === "back") return { ...m, back: fn(m.back) };
  if (s.kind === "page") {
    const pages = m.pages.slice();
    pages[s.index] = fn(pages[s.index]);
    return { ...m, pages };
  }
  return m;
}
const slotsOf = (sp: Spread): [Side, Slot][] =>
  "single" in sp ? [["single", sp.single]] : [["left", sp.left], ["right", sp.right]];
const slotLabel = (s: Slot) =>
  s.kind === "cover" ? "Cover" : s.kind === "back" ? "Back cover" : s.kind === "inside" ? "Inside cover" : `Page ${s.index + 1}`;

export function Editor({ id }: { id: string }) {
  const { mag, setMag, urls, addUrl, missing, saved, flush } = useMagazine(id);
  if (mag) shapeOf(mag);   // portrait or landscape pages, for everything below
  const thumbW = PAGE_W > PAGE_H ? 54 : 46;
  const [spreadIdx, setSpreadIdx] = useState(0);
  const [side, setSide] = useState<Side>("single");
  const [sel, setSel] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [guides, setGuidesState] = useState(() => { try { return localStorage.getItem("studio-guides") !== "off"; } catch { return true; } });
  const setGuides = (on: boolean) => { setGuidesState(on); try { localStorage.setItem("studio-guides", on ? "on" : "off"); } catch { /* ignore */ } };
  const fileRef = useRef<HTMLInputElement>(null);
  const pickTarget = useRef<{ slot: Slot; elId: string } | null>(null);

  const spreads = useMemo(() => (mag ? spreadsOf(mag) : []), [mag]);
  const spread = spreads[Math.min(spreadIdx, spreads.length - 1)];
  const slots = spread ? slotsOf(spread) : [];
  const focusSlot = slots.find(([s]) => s === side)?.[1] ?? slots.find(([, s]) => s.kind !== "inside")?.[1];
  const focusPage = mag && focusSlot ? pageAt(mag, focusSlot) : null;
  const selEl = focusPage?.els.find((e) => e.id === sel) ?? null;

  // keep focus on a real page when moving between spreads
  useEffect(() => {
    if (!spread) return;
    const real = slotsOf(spread).filter(([, s]) => s.kind !== "inside");
    if (!real.some(([s]) => s === side)) setSide(real[0]?.[0] ?? "single");
    setSel(null);
    setEditing(null);
  }, [spreadIdx]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- photos ----------
  const placePhoto = async (slot: Slot, elId: string, file: File) => {
    const { id: assetId, asset, url } = await importPhoto(file);
    addUrl(assetId, url);
    setMag((m) => withPage({ ...m, assets: { ...m.assets, [assetId]: asset } }, slot, (p) => ({
      ...p, els: p.els.map((e) => (e.id === elId ? { ...e, asset: assetId, zoom: 1, fx: 0.5, fy: 0.5 } as El : e)),
    })));
  };
  const pickPhoto = (slot: Slot, elId: string) => {
    pickTarget.current = { slot, elId };
    fileRef.current?.click();
  };
  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    const t = pickTarget.current;
    if (f && t) placePhoto(t.slot, t.elId, f);
    e.target.value = "";
  };

  const changeEl = (slot: Slot, elId: string, patch: Partial<El>) =>
    setMag((m) => {
      let next = withPage(m, slot, (p) => {
        const target = p.els.find((e) => e.id === elId);
        // moving a colour block carries the text sitting inside it
        const dx = target?.kind === "box" && patch.x !== undefined ? patch.x - target.x : 0;
        const dy = target?.kind === "box" && patch.y !== undefined ? patch.y - target.y : 0;
        const inside = (e: El) => target && e.kind === "text" &&
          e.x >= target.x - 1 && e.y >= target.y - 1 && e.x + e.w <= target.x + target.w + 1 && e.y + e.h <= target.y + target.h + 1;
        return {
          ...p,
          els: p.els.map((e) => {
            if (e.id === elId) return { ...e, ...patch } as El;
            if ((dx || dy) && inside(e)) return { ...e, x: e.x + dx, y: e.y + dy };
            return e;
          }),
        };
      });
      // recolouring a cut-out's box recolours the left page it was "cut" onto
      const color = (patch as { color?: string }).color;
      if (color && slot.kind === "page" && slot.index > 1) {
        const li = slot.index - 1;
        const left = next.pages[li];
        if (left?.els.some((e) => e.kind === "image" && e.cut?.box === elId)) next = withPage(next, { kind: "page", index: li }, (p) => ({ ...p, bg: color }));
      }
      return next;
    });

  // a cut-out shows the next page's photo, so picking/dropping a photo on it fills that photo
  const cutSource = (slot: Slot, elId: string): { slot: Slot; elId: string } => {
    if (!mag || slot.kind !== "page") return { slot, elId };
    const el = mag.pages[slot.index]?.els.find((e) => e.id === elId);
    if (el?.kind === "image" && el.cut) return { slot: { kind: "page", index: slot.index + 1 }, elId: el.cut.img };
    return { slot, elId };
  };

  const hooksFor = (s: Side, slot: Slot): EditHooks => ({
    selected: side === s ? sel : null,
    editing: side === s ? editing : null,
    onSelect: (elId) => { setSide(s); setSel(elId); if (elId !== editing) setEditing(null); },
    onEdit: (elId) => setEditing(elId),
    onPickPhoto: (elId) => { const t = cutSource(slot, elId); pickPhoto(t.slot, t.elId); },
    onDropPhoto: (elId, f) => { const t = cutSource(slot, elId); placePhoto(t.slot, t.elId, f); },
    onChange: (elId, patch) => changeEl(slot, elId, patch),
    onDelete: (elId) => removeEl(slot, elId),
    snap: guides,
  });
  // a photo running across the spine belongs to the left page; edits from the right page go there
  const ghostHooks = (leftSlot: Slot): EditHooks => {
    const h = hooksFor("left", leftSlot);
    return { ...h, onChange: (elId, patch) => changeEl(leftSlot, elId, patch.x !== undefined ? { ...patch, x: patch.x + PAGE_W } : patch) };
  };
  const removeEl = (slot: Slot, elId: string) => {
    setMag((m) => withPage(m, slot, (p) => ({ ...p, els: p.els.filter((e) => e.id !== elId) })));
    setSel(null); setEditing(null);
  };
  const addText = (slot: Slot) => {
    const p = mag ? pageAt(mag, slot) : null;
    const t = freeText(p?.bg ?? "#ffffff");
    setMag((m) => withPage(m, slot, (pg) => ({ ...pg, els: [...pg.els, t] })));
    setSel(t.id);
    setEditing(t.id); // ready to type straight away
  };

  // ---------- keyboard ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.isContentEditable || t.tagName === "INPUT" || t.tagName === "TEXTAREA") return;
      if (e.key === "Escape") { setSel(null); setEditing(null); }
      if ((e.key === "Backspace" || e.key === "Delete") && selEl && focusSlot) {
        e.preventDefault();
        if (selEl.kind === "image") changeEl(focusSlot, selEl.id, { asset: undefined } as Partial<El>);
        else removeEl(focusSlot, selEl.id);
      }
      if (e.key === "Enter" && selEl?.kind === "text") { e.preventDefault(); setEditing(selEl.id); }
      if (e.key === "ArrowRight" && !sel) setSpreadIdx((i) => Math.min(spreads.length - 1, i + 1));
      if (e.key === "ArrowLeft" && !sel) setSpreadIdx((i) => Math.max(0, i - 1));
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  // ---------- canvas size ----------
  const canvasRef = useRef<HTMLDivElement>(null);
  const [pw, setPw] = useState(300);
  useLayoutEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setPw(Math.max(120, Math.floor(Math.min((r.width - 48) / 2, (r.height - 64) * (PAGE_W / PAGE_H)))));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [mag === null]); // eslint-disable-line react-hooks/exhaustive-deps

  if (missing) return <div className="center-note">This magazine isn't in this browser. <a className="link" href="#/library">Your magazines</a></div>;
  if (!mag || !spread) return <div className="center-note muted">Opening…</div>;

  // ---------- revert the focused page (or a two-page layout) to how the template started ----------
  function revert() {
    if (!mag || !focusSlot) return;
    const p = pageAt(mag, focusSlot);
    if (!p) return;
    if (p.template.startsWith("spread:") && pageIdxsAll.length === 2) {
      const [a, b] = pageIdxsAll;
      setMag((m) => { const [l, r] = revertSpread(m.pages[a], m.pages[b]); const pages = m.pages.slice(); pages[a] = l; pages[b] = r; return { ...m, pages }; });
    } else {
      setMag((m) => withPage(m, focusSlot, (pg) => revertPage(pg, m.title)));
    }
    setSel(null); setEditing(null);
  }
  const pageIdxsAll = slots.map(([, s]) => s).filter((s): s is { kind: "page"; index: number } => s.kind === "page").map((s) => s.index);

  // ---------- spread actions ----------
  const pageIdxs = slots.map(([, s]) => s).filter((s): s is { kind: "page"; index: number } => s.kind === "page").map((s) => s.index);
  const isMiddle = pageIdxs.length === 2;
  const addSpread = () => {
    const right = slots[slots.length - 1][1];
    const at = right.kind === "page" ? right.index + 1 : mag.pages.length;
    setMag((m) => {
      const pages = m.pages.slice();
      pages.splice(at, 0, newPage("photo-margin"), newPage("photo-captions"));
      return { ...m, pages };
    });
    setSpreadIdx(spreadIdx + 1);
  };
  const deleteSpread = () => {
    if (!isMiddle) return;
    setMag((m) => ({ ...m, pages: m.pages.filter((_, i) => !pageIdxs.includes(i)) }));
    setSpreadIdx(Math.max(1, spreadIdx - 1));
  };
  // delete any middle spread from the left column (spread i holds pages 2i-3 and 2i-2)
  const deleteSpreadAt = (i: number) => {
    if (i < 2 || i > spreads.length - 3) return;
    const a = 2 * i - 3;
    setMag((m) => ({ ...m, pages: m.pages.filter((_, j) => j !== a && j !== a + 1) }));
    setSel(null);
    setSpreadIdx((cur) => (cur > i ? cur - 1 : cur === i ? Math.max(1, i - 1) : cur));
  };
  const moveSpread = (dir: -1 | 1) => {
    const a = pageIdxs[0], b = a + dir * 2;
    if (!isMiddle || b < 1 || b + 1 >= mag.pages.length - 1) return;
    setMag((m) => {
      const pages = m.pages.slice();
      [pages[a], pages[a + 1], pages[b], pages[b + 1]] = [pages[b], pages[b + 1], pages[a], pages[a + 1]];
      return { ...m, pages };
    });
    setSpreadIdx(spreadIdx + dir);
  };

  // move a middle spread (a pair of pages) from list position `from` to `to`
  const moveSpreadTo = (from: number, to: number) => {
    setMag((m) => {
      const n = m.pages.length;
      const pairs: Page[][] = [];
      for (let i = 1; i < n - 1; i += 2) pairs.push([m.pages[i], m.pages[i + 1]]);
      const a = from - 2, b = to - 2;           // list index → pair index
      const [moved] = pairs.splice(a, 1);
      pairs.splice(b, 0, moved);
      return { ...m, pages: [m.pages[0], ...pairs.flat(), m.pages[n - 1]] };
    });
    setSpreadIdx(to);
  };


  const setTitle = (title: string) =>
    setMag((m) => ({ ...m, title, back: { ...m.back, els: m.back.els.map((e, i) => (i === 1 && e.kind === "text" ? { ...e, text: title } : e)) } }));
  const setBoard = (board: string) =>
    setMag((m) => ({
      ...m, board,
      back: { ...m.back, bg: board },
      cover: { ...m.cover, bg: board },
    }));

  return (
    <div className="editor">
      <header className="top ed-top">
        <div className="top-left">
          <a className="link" href="#/library">← Magazines</a>
          <input className="ed-title" value={mag.title} onChange={(e) => setTitle(e.target.value)} aria-label="Magazine title" />
          <select className="size-select" value={mag.size ?? "A4"} title="Paper size"
            onChange={(e) => setMag((m) => ({ ...m, size: e.target.value as PaperSize }))} aria-label="Paper size">
            {PAPER_SIZES.map((z) => <option key={z} value={z}>{z}{orientationOf(mag) === "landscape" ? " landscape" : ""} · {paperOf({ size: z, orientation: mag.orientation }).mm}</option>)}
          </select>
          <span className="muted ed-saved">{saved ? "Saved" : "Saving…"}</span>
        </div>
        <nav className="top-right">
          <button className="link" onClick={async () => { await flush(); go(`view/${mag.id}`); }}>View</button>
          <DownloadMenu mag={mag} before={flush} />
        </nav>
      </header>

      {/* spreads: click to open, press and hold to drag into a new position */}
      <SpreadList
        count={spreads.length}
        current={spreadIdx}
        movable={(i) => i >= 2 && i <= spreads.length - 3}
        deletable={(i) => i >= 2 && i <= spreads.length - 3}
        onDelete={deleteSpreadAt}
        onPick={setSpreadIdx}
        onMove={moveSpreadTo}
        renderThumb={(i) => {
          const sp = spreads[i];
          return (
            <>
              <span className="ed-thumb-pages">
                {slotsOf(sp).map(([s, slot]) => {
                  const p = pageAt(mag, slot);
                  return p
                    ? <PageView key={s} page={p} width={thumbW} assets={mag.assets} urls={urls} ghosts={slot.kind === "page" ? ghostsFor(mag, slot.index) : undefined} facing={slot.kind === "page" ? facingRightOf(mag, slot.index) : undefined} />
                    : <span key={s} className="ed-thumb-inside" style={{ width: thumbW, height: thumbW * PAGE_H / PAGE_W, background: slot.kind === "inside" && i === 1 ? mag.board : "#fff" }} />;
                })}
              </span>
              <span className="ed-thumb-label">
                {"single" in sp ? slotLabel(sp.single) : slotsOf(sp).map(([, s]) => (s.kind === "page" ? s.index + 1 : "")).filter(Boolean).join("–")}
              </span>
            </>
          );
        }}
        footer={<button className="ed-add" onClick={addSpread}>+ Add spread</button>}
      />

      {/* canvas */}
      <main className="ed-canvas" ref={canvasRef} onPointerDown={(e) => { if (e.target === e.currentTarget) setSel(null); }}>
        <div className="ed-spread">
          {slots.map(([s, slot]) => {
            const p = pageAt(mag, slot);
            return (
              <div key={s} className={`ed-page ${side === s && slot.kind !== "inside" ? "focus" : ""} ${s}`}
                onPointerDown={() => { if (slot.kind !== "inside") setSide(s); }}>
                {p ? (
                  <PageView page={p} width={pw} assets={mag.assets} urls={urls} edit={hooksFor(s, slot)} guides={guides}
                    ghosts={slot.kind === "page" ? ghostsFor(mag, slot.index) : undefined}
                    facing={slot.kind === "page" ? facingRightOf(mag, slot.index) : undefined}
                    ghostEdit={slot.kind === "page" && slot.index > 0 ? ghostHooks({ kind: "page", index: slot.index - 1 }) : undefined} />
                ) : (
                  <div className="ed-inside" style={{ width: pw, height: pw * (PAGE_H / PAGE_W), background: spreadIdx === 1 ? mag.board : "#fff" }}>
                    <span style={{ color: spreadIdx === 1 && isDark(mag.board) ? "rgba(255,255,255,.7)" : undefined }}>Inside cover</span>
                  </div>
                )}
                <span className="ed-page-label">{slotLabel(slot)}</span>
              </div>
            );
          })}
        </div>
        <div className="ed-hint">
          <span className="muted">
            {selEl?.kind === "image" ? (selEl.asset ? "Drag to move the photo · double-click to replace" : "Click or drop a photo")
              : selEl?.kind === "text" ? (editing ? "Typing · Esc when done" : "Drag to move · it snaps to the centre and margins · double-click to type")
              : selEl?.kind === "box" ? "Drag to move · corner to resize" : "Click a photo or text to edit · ← → between spreads"}
          </span>
        </div>
      </main>

      {/* panel */}
      <aside className="ed-panel">
        <div className="ed-panel-body">
        {selEl && focusSlot ? (
          <ElementPanel el={selEl}
            onChange={(patch) => changeEl(focusSlot, selEl.id, patch)}
            onPlace={(where) => changeEl(focusSlot, selEl.id, placeAt(selEl, where))}
            onReplace={() => pickPhoto(focusSlot, selEl.id)}
            onDone={() => { setSel(null); setEditing(null); }} />
        ) : focusPage && focusSlot ? (
          <PagePanel slot={focusSlot} page={focusPage} mag={mag}
            onTemplate={(t) => setMag((m) => withPage(m, focusSlot, (p) => applyTemplate(focusSlot.kind === "cover" ? { ...p, bg: m.board } : p, t)))}
            onBg={(bg) => setMag((m) => {
              let next = withPage(m, focusSlot, (p) => ({
                ...p, bg,
                els: p.els.map((e) => (e.kind === "text" ? { ...e, color: isDark(bg) ? "#ffffff" : "#1b1b1b" } : e)),
              }));
              // a cut-out's left page colour is also its box colour on the next page
              const cut = focusPage.els.find((e): e is ImageEl => e.kind === "image" && !!e.cut);
              if (cut && focusSlot.kind === "page") {
                next = withPage(next, { kind: "page", index: focusSlot.index + 1 }, (p) => ({
                  ...p, els: p.els.map((e) => (e.id === cut.cut!.box && e.kind === "box" ? { ...e, color: bg } : e)),
                }));
              }
              return next;
            })}
            onBoard={setBoard}
            onAddText={() => addText(focusSlot)} />
        ) : null}

        {isMiddle && !selEl && (
          <SpreadPanel onPick={(t) => setMag((m) => {
            const [a, b] = pageIdxs;
            const [l, r] = applySpreadTemplate(m.pages[a], m.pages[b], t);
            const pages = m.pages.slice(); pages[a] = l; pages[b] = r;
            return { ...m, pages };
          })} current={mag.pages[pageIdxs[0]]?.template} />
        )}

        {isMiddle && !selEl && (
          <div className="panel-section">
            <h4>Spread</h4>
            <div className="row">
              <button className="chip" onClick={() => moveSpread(-1)}>← Move</button>
              <button className="chip" onClick={() => moveSpread(1)}>Move →</button>
              <ConfirmButton className="chip danger" label="Delete" confirmLabel="Click to delete" onConfirm={deleteSpread} />
            </div>
          </div>
        )}
        </div>
        <div className="ed-panel-foot">
          <button className={`toggle ${guides ? "on" : ""}`} onClick={() => setGuides(!guides)} title="Show the 5 × 5 layout grid (50pt margins, 20pt gutters)">
            {guides ? "Margins on" : "Margins"}
          </button>
          {focusSlot && focusSlot.kind !== "inside" && (
            <ConfirmButton className="toggle" label="↺ Revert to original" confirmLabel="Click again to revert"
              title="Put this page's layout back the way it started. Photos and words stay." onConfirm={revert} />
          )}
        </div>
      </aside>

      <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
    </div>
  );
}

// ---------- right panel: page ----------
function PagePanel({ slot, page, mag, onTemplate, onBg, onBoard, onAddText }: {
  slot: Slot; page: Page; mag: Magazine;
  onTemplate: (t: Template) => void; onBg: (c: string) => void; onBoard: (c: string) => void; onAddText: () => void;
}) {
  const group = slot.kind === "cover" ? "cover" : "page";
  const list = TEMPLATES.filter((t) => t.group === group);
  // a photo filling the whole page (its own, or one running across from the facing page) hides the colour behind it
  const fills = (e: El) => e.kind === "image" && e.x <= 0 && e.y <= 0 && e.x + e.w >= PAGE_W && e.y + e.h >= PAGE_H;
  const hidden = page.els.some(fills) || (slot.kind === "page" && ghostsFor(mag, slot.index).some(fills));
  const previews = useMemo(
    () => Object.fromEntries(list.map((t) => [t.id, applyTemplate({ id: t.id, template: "", bg: "#ffffff", els: [] }, t)])),
    [group], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const grid = (set: "yours" | "extra") => (
    <div className="tpl-grid">
      {list.filter((t) => t.set === set).map((t) => (
        <button key={t.id} className={`tpl ${page.template === t.id ? "on" : ""}`} onClick={() => onTemplate(t)} title={`From “${t.ref}”`}>
          <PageView page={previews[t.id]} width={64} assets={{}} urls={{}} />
          <span>{t.name}</span>
        </button>
      ))}
    </div>
  );
  return (
    <>
      <div className="panel-section">
        <button className="btn small" onClick={onAddText}>+ Add text</button>
        <p className="muted small">Drag any text to move it. Double-click to type.</p>
      </div>
      {slot.kind !== "back" && (
        <div className="panel-section">
          <h4>Layouts from the travel books</h4>
          {grid("yours")}
        </div>
      )}
      {/* only offer colours that would actually show on this page */}
      {slot.kind === "cover" && !hidden && (
        <div className="panel-section">
          <h4>Cover colour</h4>
          <Swatches value={mag.board} onPick={onBoard} skipLight />
          <p className="muted small">Also used for the back cover and the inside of the hardcover.</p>
        </div>
      )}
      {slot.kind === "back" && (
        <div className="panel-section">
          <h4>Hardcover colour</h4>
          <Swatches value={mag.board} onPick={onBoard} skipLight />
          <p className="muted small">The same colour as the cover. Click the text on the back cover to edit it.</p>
        </div>
      )}
      {slot.kind === "page" && !hidden && (
        <div className="panel-section">
          <h4>Background</h4>
          <Swatches value={page.bg} onPick={onBg} />
        </div>
      )}
    </>
  );
}

// ---------- right panel: photo / text ----------
type Where = "left" | "centre" | "right" | "top" | "middle" | "bottom";
const SIZES = [10, 12, 16, 20, 24, 32];
// snap a text box or block to a margin or the centre of the page
function placeAt(el: El, where: Where): Partial<El> {
  const m = GRID.margin;
  switch (where) {
    case "left": return { x: m, ...(el.kind === "text" ? { align: "left" } : {}) } as Partial<El>;
    case "centre": return { x: (PAGE_W - el.w) / 2, ...(el.kind === "text" ? { align: "center" } : {}) } as Partial<El>;
    case "right": return { x: PAGE_W - m - el.w, ...(el.kind === "text" ? { align: "right" } : {}) } as Partial<El>;
    case "top": return { y: m };
    case "middle": return { y: (PAGE_H - el.h) / 2 };
    case "bottom": return { y: PAGE_H - m - el.h };
  }
}

function PlaceRow({ onPlace }: { onPlace: (w: Where) => void }) {
  return (
    <div className="field">Place on the page
      <div className="place">
        <button className="chip" onClick={() => onPlace("left")} title="Against the left margin">⇤ Left</button>
        <button className="chip" onClick={() => onPlace("centre")} title="Centre of the page">Centre</button>
        <button className="chip" onClick={() => onPlace("right")} title="Against the right margin">Right ⇥</button>
        <button className="chip" onClick={() => onPlace("top")} title="Top margin">Top</button>
        <button className="chip" onClick={() => onPlace("middle")} title="Middle of the page">Middle</button>
        <button className="chip" onClick={() => onPlace("bottom")} title="Bottom margin">Bottom</button>
      </div>
    </div>
  );
}

// panel title (closing: click the empty canvas or press Esc)
function PanelHead({ title }: { title: string; onClose?: () => void }) {
  return <div className="panel-head"><h4>{title}</h4></div>;
}

function ElementPanel({ el, onChange, onPlace, onReplace, onDone }: {
  el: El; onChange: (p: Partial<El>) => void; onPlace: (w: Where) => void; onReplace: () => void; onDone: () => void;
}) {
  if (el.kind === "image") {
    const e = el as ImageEl;
    return (
      <div className="panel-section">
        <PanelHead title="Photo" onClose={onDone} />
        {e.cut ? (
          <p className="muted small">This is cut out of the photo on the next page — it shows whatever sits under the coloured box there. Move or resize the box, or drag the photo, and this follows.</p>
        ) : e.asset ? (
          <>
            <label className="field">Zoom
              <input type="range" min={1} max={3} step={0.01} value={e.zoom}
                onChange={(ev) => onChange({ zoom: +ev.target.value } as Partial<El>)} />
            </label>
            <div className="row">
              <button className="chip" onClick={onReplace}>Replace</button>
              <button className="chip" onClick={() => onChange({ zoom: 1, fx: 0.5, fy: 0.5 } as Partial<El>)}>Reset crop</button>
              <button className="chip danger" onClick={() => onChange({ asset: undefined } as Partial<El>)}>Remove</button>
            </div>
          </>
        ) : (
          <button className="btn small" onClick={onReplace}>Add photo</button>
        )}
      </div>
    );
  }
  if (el.kind === "text") {
    const t = el as TextEl;
    const set = (p: Partial<TextEl>) => onChange(p as Partial<El>);
    return (
      <div className="panel-section">
        <PanelHead title="Text" onClose={onDone} />
        <p className="muted small">Double-click the text to type · × on the box or the Delete key removes it</p>
        <PlaceRow onPlace={onPlace} />
        <div className="fonts">
          {FONTS.map((f) => (
            <button key={f.id} className={`font-opt ${(t.font ?? "general-sans") === f.id ? "on" : ""}`} style={{ fontFamily: f.css }} onClick={() => set({ font: f.id })}>
              {f.name}<span>{f.kind}</span>
            </button>
          ))}
        </div>
        <div className="field">Size {!SIZES.includes(t.size) && <span className="muted">· now {t.size}pt</span>}
          <div className="sizes">
            {SIZES.map((n) => (
              <button key={n} className={`chip ${t.size === n ? "on" : ""}`} onClick={() => set({ size: n })}>{n}</button>
            ))}
          </div>
        </div>
        <div className="row">
          {([400, 500, 600, 700] as const).map((w) => (
            <button key={w} className={`chip ${t.weight === w ? "on" : ""}`} style={{ fontWeight: w }} onClick={() => set({ weight: w })}>
              {w === 400 ? "Regular" : w === 500 ? "Medium" : w === 600 ? "Semibold" : "Bold"}
            </button>
          ))}
        </div>
        <div className="row">
          {(["left", "center", "right"] as const).map((a) => (
            <button key={a} className={`chip ${t.align === a ? "on" : ""}`} onClick={() => set({ align: a })}>{a[0].toUpperCase() + a.slice(1)}</button>
          ))}
        </div>
        <label className="field">Line spacing <span className="muted">{t.leading.toFixed(2)}</span>
          <input type="range" min={0.9} max={2.4} step={0.05} value={t.leading} onChange={(ev) => set({ leading: +ev.target.value })} />
        </label>
        <h4>Colour</h4>
        <Swatches value={t.color} onPick={(c) => set({ color: c })} />
      </div>
    );
  }
  if (el.kind === "box") {
    const b = el as BoxEl;
    return (
      <div className="panel-section">
        <PanelHead title="Colour block" onClose={onDone} />
        <p className="muted small">Drag to move, corner to resize · × or the Delete key removes it</p>
        <Swatches value={b.color} onPick={(c) => onChange({ color: c } as Partial<El>)} />
        <PlaceRow onPlace={onPlace} />
      </div>
    );
  }
  return null;
}

// ---------- right panel: layouts that use both pages ----------
function SpreadPanel({ onPick, current }: { onPick: (t: SpreadTemplate) => void; current?: string }) {
  const previews = useMemo(() => SPREAD_TEMPLATES.map((t) => {
    const { left, right } = t.build();
    const l: Page = { id: "l", template: "", bg: "#ffffff", els: left };
    const r: Page = { id: "r", template: "", bg: "#ffffff", els: right };
    const ghosts = left.filter((e) => e.x + e.w > PAGE_W).map((e) => ({ ...e, x: e.x - PAGE_W }));
    return { t, l, r, ghosts };
  }), []);
  return (
    <div className="panel-section">
      <h4>Across the spread</h4>
      <div className="tpl-grid two">
        {previews.map(({ t, l, r, ghosts }) => (
          <button key={t.id} className={`tpl ${current === `spread:${t.id}` ? "on" : ""}`} onClick={() => onPick(t)} title={`From “${t.ref}”`}>
            <span className="tpl-spread">
              <PageView page={l} width={52} assets={{}} urls={{}} />
              <PageView page={r} width={52} assets={{}} urls={{}} ghosts={ghosts} />
            </span>
            <span>{t.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Swatches({ value, onPick, skipLight }: { value: string; onPick: (c: string) => void; skipLight?: boolean }) {
  const list = skipLight ? PALETTE.filter((c) => isDark(c)) : PALETTE;
  return (
    <div className="swatches">
      {list.map((c) => (
        <button key={c} className={`swatch ${value.toLowerCase() === c ? "on" : ""}`} style={{ background: c }} onClick={() => onPick(c)} aria-label={c} />
      ))}
      <label className="swatch custom" title="Pick any colour">
        <input type="color" value={value} onChange={(e) => onPick(e.target.value)} />
      </label>
    </div>
  );
}
