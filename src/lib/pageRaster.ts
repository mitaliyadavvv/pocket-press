// Draws a page onto a canvas straight from the magazine model — used to make the flip video.
// Same geometry as the editor and the PDF: photos via imageView (crops, cut-outs), spreads via
// ghosts, text wrapped with the same greedy rule.
import { El, Magazine, Page, PAGE_H, PAGE_W, TextEl, FONTS } from "./model";
import { assetBlob, imageView } from "./store";

const familyOf = (id?: string) => (FONTS.find((f) => f.id === id) ?? FONTS[0]).name;

export async function loadPhotos(m: Magazine, maxEdge = 2200): Promise<Record<string, ImageBitmap>> {
  const out: Record<string, ImageBitmap> = {};
  for (const id of Object.keys(m.assets)) {
    const blob = await assetBlob(id);
    if (!blob) continue;
    const a = m.assets[id];
    const k = Math.min(1, maxEdge / Math.max(a.w, a.h));
    out[id] = await createImageBitmap(blob, { resizeWidth: Math.round(a.w * k), resizeHeight: Math.round(a.h * k), resizeQuality: "high" });
  }
  return out;
}

// make sure every font + weight a magazine uses is ready before drawing text
export async function loadFonts(m: Magazine) {
  const need = new Set<string>();
  for (const p of [m.cover, ...m.pages, m.back]) for (const e of p.els) if (e.kind === "text") need.add(`${e.weight}|${familyOf(e.font)}`);
  await Promise.all([...need].map((k) => { const [w, f] = k.split("|"); return document.fonts.load(`${w} 24px "${f}"`); }));
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    if (!para.trim()) { lines.push(""); continue; }
    let line = "";
    for (const word of para.split(/(\s+)/)) {
      const tryLine = line + word;
      if (line && ctx.measureText(tryLine.trimEnd()).width > width) { lines.push(line.trimEnd()); line = word.trimStart(); }
      else line = tryLine;
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

function drawText(ctx: CanvasRenderingContext2D, el: TextEl) {
  if (!el.text.trim()) return;
  ctx.save();
  ctx.font = `${el.weight} ${el.size}px "${familyOf(el.font)}"`;
  ctx.fillStyle = el.color;
  ctx.textBaseline = "alphabetic";
  const lines = wrap(ctx, el.text, el.w);
  const lineH = el.size * el.leading;
  const m = ctx.measureText("Hg");
  const ascent = m.fontBoundingBoxAscent ?? el.size * 0.8;
  const descent = m.fontBoundingBoxDescent ?? el.size * 0.2;
  const content = ascent + descent;
  const total = lines.length * lineH;
  const off = el.valign === "top" ? 0 : el.valign === "middle" ? (el.h - total) / 2 : el.h - total;
  lines.forEach((line, i) => {
    if (!line) return;
    const w = ctx.measureText(line).width;
    const dx = el.align === "left" ? 0 : el.align === "center" ? (el.w - w) / 2 : el.w - w;
    ctx.fillText(line, el.x + dx, el.y + off + i * lineH + (lineH - content) / 2 + ascent);
  });
  ctx.restore();
}

// Draw one page into ctx at (0,0) with size w × (w * PAGE_H / PAGE_W).
export function drawPage(ctx: CanvasRenderingContext2D, page: Page, w: number, m: Magazine,
  photos: Record<string, ImageBitmap>, extra: { ghosts?: El[]; facing?: Page } = {}) {
  const s = w / PAGE_W;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, w, PAGE_H * s); ctx.clip();
  ctx.fillStyle = page.bg; ctx.fillRect(0, 0, w, PAGE_H * s);
  ctx.scale(s, s);
  for (const el of [...(extra.ghosts ?? []), ...page.els]) {
    if (el.kind === "box") { ctx.fillStyle = el.color; ctx.fillRect(el.x, el.y, el.w, el.h); }
    else if (el.kind === "image") {
      const v = imageView(el, m.assets, extra.facing);
      if (!v.asset || !v.place || !photos[v.asset]) continue;
      ctx.save();
      ctx.beginPath(); ctx.rect(v.x, v.y, v.w, v.h); ctx.clip();
      ctx.drawImage(photos[v.asset], v.x + v.place.x, v.y + v.place.y, v.place.w, v.place.h);
      ctx.restore();
    } else drawText(ctx, el);
  }
  ctx.restore();
}

// Rasterise a page to its own canvas (drawn once, reused for every frame of the video).
export function pageCanvas(page: Page, w: number, m: Magazine, photos: Record<string, ImageBitmap>, extra: { ghosts?: El[]; facing?: Page } = {}) {
  const c = document.createElement("canvas");
  c.width = Math.round(w); c.height = Math.round(w * PAGE_H / PAGE_W);
  drawPage(c.getContext("2d")!, page, w, m, photos, extra);
  return c;
}
