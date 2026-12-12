import { PDFDocument, PDFFont, rgb } from "pdf-lib";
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

// Build the PDF in memory (used for downloading and for sharing).
export async function buildPdf(m: Magazine, onProgress?: (done: number, total: number) => void): Promise<File> {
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

  const pages: Page[] = [m.cover, ...m.pages, m.back];
  const bitmaps = new Map<string, ImageBitmap>();
  const getBitmap = async (id: string) => {
    if (!bitmaps.has(id)) {
      const blob = await assetBlob(id);
      if (!blob) return null;
      bitmaps.set(id, await createImageBitmap(blob));
    }
    return bitmaps.get(id)!;
  };

  for (let pi = 0; pi < pages.length; pi++) {
    const page = pages[pi];
    const p = doc.addPage([A4_W, A4_H]);
    p.drawRectangle({ x: 0, y: 0, width: A4_W, height: A4_H, color: hex(page.bg) });

    // a right-hand page also shows the facing page's photos that cross the spine
    const inner = pi - 1;
    const els: El[] = inner >= 0 && inner < m.pages.length ? [...ghostsFor(m, inner), ...page.els] : page.els;
    for (const el of els) {
      const x = el.x * S, w = el.w * S, h = el.h * S;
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
        p.drawImage(img, { x: v.x * S, y: A4_H - (v.y * S + v.h * S), width: v.w * S, height: v.h * S });
      } else {
        drawText(p, el, await fontFor(el));
      }
    }
    onProgress?.(pi + 1, pages.length);
  }

  bitmaps.forEach((b) => b.close());
  const bytes = await doc.save();
  const name = `${m.title.replace(/[^\w\- ]+/g, "").trim() || "magazine"}.pdf`;
  return new File([bytes], name, { type: "application/pdf" });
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

export async function exportPdf(m: Magazine, onProgress?: (done: number, total: number) => void) {
  downloadFile(await buildPdf(m, onProgress));
}

// Share through the device's own share sheet (WhatsApp, Messages, AirDrop, mail…).
// Returns "shared", "cancelled", or "downloaded" when the browser can't share files.
export async function sharePdf(m: Magazine, onProgress?: (done: number, total: number) => void) {
  const file = await buildPdf(m, onProgress);
  const data = { files: [file], title: m.title, text: `${m.title} — made with pocket press` };
  if (navigator.canShare?.(data)) {
    try { await navigator.share(data); return "shared" as const; }
    catch (e) { if ((e as Error).name === "AbortError") return "cancelled" as const; }
  }
  downloadFile(file);
  return "downloaded" as const;
}

function drawText(p: ReturnType<PDFDocument["addPage"]>, el: TextEl, font: PDFFont) {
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
    p.drawText(line, { x: el.x * S + dx, y: baseline, size, font, color });
  });
}
