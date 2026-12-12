import { PDFDocument, PDFFont, PDFPage, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { El, Magazine, Page, PAGE_W, TextEl, ghostsFor, facingRightOf } from "./model";
import { assetBlob, imageView } from "./store";

// Print-ready PDF: true A4 pages, vector General Sans text, photos cropped exactly
// as framed and rendered at 300 dpi.
const A4_W = 595.28, A4_H = 841.89;
const S = A4_W / PAGE_W;           // model points → exact A4 points
const DPI = 300;

const hex = (h: string) => {
  const n = parseInt(h.replace("#", ""), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

// greedy word wrap — the same rule the browser uses for the on-screen text
export function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    if (!para.trim()) { lines.push(""); continue; }
    let line = "";
    for (const word of para.split(/(\s+)/)) {
      const tryLine = line + word;
      if (line && font.widthOfTextAtSize(tryLine.trimEnd(), size) > width) {
        lines.push(line.trimEnd());
        line = word.trimStart();
      } else line = tryLine;
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

export type PdfMode = "print" | "book";

// Build the PDF in memory.
//   print: single A4 pages in reading order (cover, pages, back) — what a print shop wants
//   book:  each PDF page is what you see with the book open — the cover alone, then
//          [inside cover | page 1], [2 | 3] … [last | inside back cover], then the back alone
export async function buildPdf(m: Magazine, onProgress?: (done: number, total: number) => void, mode: PdfMode = "print"): Promise<File> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(m.title);
  doc.setCreator("pocket press");

  // embed only the font + weight combinations this magazine uses
  const fonts = new Map<string, PDFFont>();
  const fontFor = async (el: TextEl) => {
    const key = `${el.font ?? "general-sans"}-${el.weight}`;
    if (!fonts.has(key)) {
      const bytes = await fetch(`/fonts/${key}.ttf`).then((r) => r.arrayBuffer());
      fonts.set(key, await doc.embedFont(bytes, { subset: true }));
    }
    return fonts.get(key)!;
  };

  const bitmaps = new Map<string, ImageBitmap>();
  const getBitmap = async (id: string) => {
    if (!bitmaps.has(id)) {
      const blob = await assetBlob(id);
      if (!blob) return null;
      bitmaps.set(id, await createImageBitmap(blob));
    }
    return bitmaps.get(id)!;
  };

  // draw one magazine page into a PDF page, `ox` points from the left edge.
  // `inner` is the index in m.pages (-1 for the covers).
  const drawPage = async (p: PDFPage, page: Page, ox: number, inner: number) => {
    p.drawRectangle({ x: ox, y: 0, width: A4_W, height: A4_H, color: hex(page.bg) });
    // a right-hand page also shows the facing page's photos that cross the spine
    const els: El[] = inner >= 0 ? [...ghostsFor(m, inner), ...page.els] : page.els;
    for (const el of els) {
      const x = ox + el.x * S, w = el.w * S, h = el.h * S;
      const y = A4_H - (el.y * S + h);          // PDF origin is bottom-left
      if (el.kind === "box") {
        p.drawRectangle({ x, y, width: w, height: h, color: hex(el.color) });
      } else if (el.kind === "image") {
        // what this frame shows (its own photo, or a cut-out of the facing page's photo)
        const v = imageView(el, m.assets, inner >= 0 ? facingRightOf(m, inner) : undefined);
        if (!v.asset || !v.place) continue;
        const bmp = await getBitmap(v.asset);
        if (!bmp) continue;
        // render just the visible crop at 300 dpi (never larger than the photo itself)
        const a = m.assets[v.asset];
        const pxW = Math.round((v.w / 72) * DPI), pxH = Math.round((v.h / 72) * DPI);
        const srcScale = a.w / v.place.w;        // photo pixels per frame point
        const k = Math.min(1, (v.w * srcScale) / pxW);
        const cw = Math.max(1, Math.round(pxW * k)), chh = Math.max(1, Math.round(pxH * k));
        const c = document.createElement("canvas");
        c.width = cw; c.height = chh;
        const ctx = c.getContext("2d")!;
        ctx.imageSmoothingQuality = "high";
        const f = cw / v.w;
        ctx.drawImage(bmp, v.place.x * f, v.place.y * f, v.place.w * f, v.place.h * f);
        const jpg = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/jpeg", 0.92));
        const img = await doc.embedJpg(await jpg.arrayBuffer());
        p.drawImage(img, { x: ox + v.x * S, y: A4_H - (v.y * S + v.h * S), width: v.w * S, height: v.h * S });
      } else {
        drawText(p, el, await fontFor(el), ox);
      }
    }
  };

  const n = m.pages.length;
  if (mode === "print") {
    const all: [Page, number][] = [[m.cover, -1], ...m.pages.map((pg, i) => [pg, i] as [Page, number]), [m.back, -1]];
    for (let i = 0; i < all.length; i++) {
      await drawPage(doc.addPage([A4_W, A4_H]), all[i][0], 0, all[i][1]);
      onProgress?.(i + 1, all.length);
    }
  } else {
    const total = 2 + Math.ceil((n + 2) / 2);
    let done = 0;
    const tick = () => onProgress?.(++done, total);
    const inside = (p: PDFPage, ox: number, color: string) => p.drawRectangle({ x: ox, y: 0, width: A4_W, height: A4_H, color: hex(color) });
    // cover on its own
    await drawPage(doc.addPage([A4_W, A4_H]), m.cover, 0, -1); tick();
    // [inside cover | page 1]
    let sp = doc.addPage([A4_W * 2, A4_H]);
    inside(sp, 0, m.board);
    if (n) await drawPage(sp, m.pages[0], A4_W, 0);
    tick();
    // [2 | 3] …
    for (let i = 1; i < n - 1; i += 2) {
      sp = doc.addPage([A4_W * 2, A4_H]);
      await drawPage(sp, m.pages[i], 0, i);
      await drawPage(sp, m.pages[i + 1], A4_W, i + 1);
      tick();
    }
    // [last page | inside back cover]
    if (n > 1) {
      sp = doc.addPage([A4_W * 2, A4_H]);
      await drawPage(sp, m.pages[n - 1], 0, n - 1);
      inside(sp, A4_W, "#ffffff");
      tick();
    }
    // back cover on its own
    await drawPage(doc.addPage([A4_W, A4_H]), m.back, 0, -1); tick();
  }

  bitmaps.forEach((b) => b.close());
  const bytes = await doc.save();
  const base = m.title.replace(/[^\w\- ]+/g, "").trim() || "magazine";
  return new File([bytes], mode === "book" ? `${base} – book preview.pdf` : `${base} – print.pdf`, { type: "application/pdf" });
}

export function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function exportPdf(m: Magazine, onProgress?: (done: number, total: number) => void, mode: PdfMode = "print") {
  downloadFile(await buildPdf(m, onProgress, mode));
}

function drawText(p: PDFPage, el: TextEl, font: PDFFont, ox = 0) {
  if (!el.text.trim()) return;
  const size = el.size * S;
  const lines = wrap(el.text, font, el.size, el.w);   // wrap in model units, like the screen
  const lineH = size * el.leading;
  const content = font.heightAtSize(size);              // ascender → descender
  const ascent = font.heightAtSize(size, { descender: false });
  const total = lines.length * lineH;
  const boxTop = A4_H - el.y * S, boxH = el.h * S, boxW = el.w * S;
  const offset = el.valign === "top" ? 0 : el.valign === "middle" ? (boxH - total) / 2 : boxH - total;
  const color = hex(el.color);
  lines.forEach((line, i) => {
    if (!line) return;
    const lw = font.widthOfTextAtSize(line, size);
    const dx = el.align === "left" ? 0 : el.align === "center" ? (boxW - lw) / 2 : boxW - lw;
    // CSS puts half the extra line height above the glyphs, so match that
    const baseline = boxTop - offset - i * lineH - (lineH - content) / 2 - ascent;
    p.drawText(line, { x: ox + el.x * S + dx, y: baseline, size, font, color });
  });
}
