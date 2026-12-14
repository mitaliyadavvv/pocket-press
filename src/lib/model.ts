// Everything is laid out in PDF points on an A4 page (595 × 842).
// The editor, the flipbook and the PDF all read this same model.
// The page canvas in points. Portrait is 595 × 842 (A4's shape); landscape swaps them.
// These are live bindings: setShape() switches them for the magazine being worked on.
export let PAGE_W = 595;
export let PAGE_H = 842;

export type ImageEl = {
  id: string;
  kind: "image";
  x: number; y: number; w: number; h: number;
  asset?: string;   // id of a photo in the asset store
  zoom: number;     // 1 = just fills the frame
  fx: number;       // 0..1 horizontal crop position
  fy: number;       // 0..1 vertical crop position
  // a "cut-out": instead of its own photo, this frame (on a left page) shows the part of the
  // facing right page's photo `img` that sits under the coloured box `box`, in the same spot
  cut?: { img: string; box: string };
};

export type FontId = "general-sans" | "gambetta" | "clash-display" | "jetbrains-mono";

// free for commercial use: General Sans, Gambetta, Clash Display (Fontshare), JetBrains Mono (OFL)
export const FONTS: { id: FontId; name: string; kind: string; css: string }[] = [
  { id: "general-sans", name: "General Sans", kind: "Sans", css: '"General Sans", system-ui, sans-serif' },
  { id: "gambetta", name: "Gambetta", kind: "Serif", css: '"Gambetta", Georgia, serif' },
  { id: "clash-display", name: "Clash Display", kind: "Display", css: '"Clash Display", system-ui, sans-serif' },
  { id: "jetbrains-mono", name: "JetBrains Mono", kind: "Mono", css: '"JetBrains Mono", ui-monospace, monospace' },
];
export const fontCss = (id?: FontId) => (FONTS.find((f) => f.id === id) ?? FONTS[0]).css;

export type TextEl = {
  id: string;
  kind: "text";
  x: number; y: number; w: number; h: number;
  text: string;
  font?: FontId;                        // defaults to General Sans
  free?: boolean;                       // added by the person, not part of the layout
  size: number;                         // pt
  weight: 400 | 500 | 600 | 700;
  color: string;
  align: "left" | "center" | "right";
  valign: "top" | "middle" | "bottom";
  leading: number;                      // line height as a multiple of size
};

export type BoxEl = {
  id: string;
  kind: "box";
  free?: boolean;
  x: number; y: number; w: number; h: number;
  color: string;
};

export type El = ImageEl | TextEl | BoxEl;

export type Page = {
  id: string;
  template: string;
  bg: string;
  els: El[];
};

export type Asset = { w: number; h: number };

// a published, link-shareable copy (see cloud.ts)
export type ShareInfo = { id: string; photos: Record<string, string>; publishedAt: number };

// Paper sizes. All A-sizes share one proportion (1:√2), so every layout fits each of them;
// pages are designed on the PAGE_W × PAGE_H canvas and scaled to the real paper on export.
export type PaperSize = "A3" | "A4" | "A5" | "A6";
export const PAPER: Record<PaperSize, { w: number; h: number; mm: string; note: string }> = {
  A3: { w: 841.89, h: 1190.55, mm: "297 × 420 mm", note: "Coffee-table" },
  A4: { w: 595.28, h: 841.89, mm: "210 × 297 mm", note: "Classic magazine" },
  A5: { w: 419.53, h: 595.28, mm: "148 × 210 mm", note: "Journal" },
  A6: { w: 297.64, h: 419.53, mm: "105 × 148 mm", note: "Pocket" },
};
export const SIZES = Object.keys(PAPER) as PaperSize[];
export const sizeOf = (m: { size?: PaperSize }): PaperSize => m.size ?? "A4";
// how big the book looks on screen, relative to the largest (A3)
export const DISPLAY_SCALE: Record<PaperSize, number> = { A3: 1, A4: 0.8, A5: 0.62, A6: 0.47 };

export type Magazine = {
  id: string;
  title: string;
  board: string;            // hardcover colour
  cover: Page;
  pages: Page[];            // inner pages, always an even number
  back: Page;
  assets: Record<string, Asset>;
  size?: PaperSize;         // paper size, A4 when missing (older magazines)
  orientation?: Orientation; // portrait when missing; fixed once the magazine is made
  share?: ShareInfo;
  createdAt: number;
  updatedAt: number;
};

export const uid = () => Math.random().toString(36).slice(2, 10);

// The layout grid every template is built on (from the Figma file):
// 5 columns × 5 rows, 50pt margins, 20pt gutters, stretched to the page.
export const GRID = { cols: 5, rows: 5, margin: 50, gutter: 20 };
const track = (size: number, n: number) => (size - GRID.margin * 2 - GRID.gutter * (n - 1)) / n;
export let COL_W = 0, ROW_H = 0;
// every edge in the grid, plus the page edges and centre — what dragged things snap to
export let SNAP_X: number[] = [], SNAP_Y: number[] = [];
function grid() {
  COL_W = track(PAGE_W, GRID.cols);
  ROW_H = track(PAGE_H, GRID.rows);
  SNAP_X = [0, PAGE_W / 2, PAGE_W, ...Array.from({ length: GRID.cols }, (_, i) => {
    const a = GRID.margin + i * (COL_W + GRID.gutter); return [a, a + COL_W];
  }).flat()];
  SNAP_Y = [0, PAGE_H / 2, PAGE_H, ...Array.from({ length: GRID.rows }, (_, i) => {
    const a = GRID.margin + i * (ROW_H + GRID.gutter); return [a, a + ROW_H];
  }).flat()];
}
grid();

// Portrait or landscape (wider than tall, like a Lego instruction book).
export type Orientation = "portrait" | "landscape";
export const orientationOf = (m: { orientation?: Orientation }): Orientation => m.orientation ?? "portrait";
let shape: Orientation = "portrait";
export function setShape(o: Orientation) {
  if (o === shape) return;
  shape = o;
  [PAGE_W, PAGE_H] = o === "landscape" ? [842, 595] : [595, 842];
  grid();
}
export const shapeOf = (m: { orientation?: Orientation }) => { setShape(orientationOf(m)); return m; };
// real paper in points, turned for landscape
export const paperOf = (m: { size?: PaperSize; orientation?: Orientation }) => {
  const p = PAPER[sizeOf(m)];
  return orientationOf(m) === "landscape" ? { w: p.h, h: p.w, mm: p.mm.replace(/^(\d+) × (\d+)/, "$2 × $1") } : { w: p.w, h: p.h, mm: p.mm };
};

// colours lifted from the Rajasthan and Uttarakhand books
export const PALETTE = [
  "#ffffff", "#f1f0ed", "#1b1b1b",
  "#b80000", "#1a29a3", "#d56cc1", "#776f00", "#2f5d50", "#e8b04a",
];

export const isDark = (hex: string) => {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b < 140;
};

// A spread is what the reader sees with the book open.
// [inside front cover | page 1], [page 2 | page 3], … [page N | inside back cover]
export type Slot = { kind: "cover" } | { kind: "back" } | { kind: "inside" } | { kind: "page"; index: number };
export type Spread = { id: string; left: Slot; right: Slot } | { id: string; single: Slot };

export function spreadsOf(m: Magazine): Spread[] {
  const out: Spread[] = [{ id: "cover", single: { kind: "cover" } }];
  const n = m.pages.length;
  out.push({ id: "s0", left: { kind: "inside" }, right: { kind: "page", index: 0 } });
  for (let i = 1; i < n - 1; i += 2) {
    out.push({ id: `s${i}`, left: { kind: "page", index: i }, right: { kind: "page", index: i + 1 } });
  }
  out.push({ id: "slast", left: { kind: "page", index: n - 1 }, right: { kind: "inside" } });
  out.push({ id: "back", single: { kind: "back" } });
  return out;
}

// A left-hand page's elements may run past the spine (x + w > PAGE_W) — photos across
// the spread. The facing right page shows that overflow, shifted back by a page width.
export const facingLeftIndex = (pageIndex: number) => (pageIndex > 0 && pageIndex % 2 === 0 ? pageIndex - 1 : -1);
export function ghostsFor(m: Magazine, pageIndex: number): El[] {
  const li = facingLeftIndex(pageIndex);
  if (li < 0 || !m.pages[li]) return [];
  return m.pages[li].els.filter((e) => e.x + e.w > PAGE_W).map((e) => ({ ...e, x: e.x - PAGE_W }));
}

// the right page facing a left page (left pages are the odd indexes)
export const facingRightIndex = (pageIndex: number, count: number) =>
  pageIndex % 2 === 1 && pageIndex + 1 < count ? pageIndex + 1 : -1;
export const facingRightOf = (m: Magazine, pageIndex: number): Page | undefined => {
  const r = facingRightIndex(pageIndex, m.pages.length);
  return r < 0 ? undefined : m.pages[r];
};

export const pageAt = (m: Magazine, s: Slot): Page | null =>
  s.kind === "cover" ? m.cover : s.kind === "back" ? m.back : s.kind === "page" ? m.pages[s.index] ?? null : null;
