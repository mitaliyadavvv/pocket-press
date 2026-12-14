import { El, ImageEl, Page, TextEl, BoxEl, uid, isDark } from "./model";
import * as model from "./model";

// Every layout is designed on the portrait page (595 × 842) and refitted to the current
// page shape by fit(), so landscape magazines get the same layouts.
const PAGE_W = 595, PAGE_H = 842;

// Layouts measured from every spread of Rajastan 2026 and Uttarakhand 2024
// (spreads are 1190 × 842pt, so right-page numbers are shifted back by 595),
// plus a few classic editorial extras.
const M = 50;
const INNER = PAGE_W - M * 2; // 495
const RED = "#b80000", BLUE = "#1a29a3", PINK = "#d56cc1";

const img = (x: number, y: number, w: number, h: number): ImageEl =>
  ({ id: uid(), kind: "image", x, y, w, h, zoom: 1, fx: 0.5, fy: 0.5 });

const txt = (x: number, y: number, w: number, h: number, text: string, o: Partial<TextEl> = {}): TextEl => ({
  id: uid(), kind: "text", x, y, w, h, text,
  font: "general-sans", size: 9, weight: 400, color: "#1b1b1b", align: "left", valign: "top", leading: 1.35,
  ...o,
});
const right = (y: number, text: string, o: Partial<TextEl> = {}) => txt(PAGE_W - M - 250, y, 250, 30, text, { align: "right", ...o });
const box = (x: number, y: number, w: number, h: number, color = "#ffffff"): BoxEl =>
  ({ id: uid(), kind: "box", x, y, w, h, color });

// Refit portrait-designed elements to the current page (model.PAGE_W × model.PAGE_H).
// Margins stay 50pt and page edges stay edges: [0,M] and [W-M,W] keep their size, the space
// between the margins stretches. Spread layouts (x up to 1190) are refitted page by page.
// Text keeps its height and size and stays centred where it was; photos and boxes stretch.
function axis(v: number, from: number, to: number) {
  if (v <= M) return v;
  if (v >= from - M) return to - (from - v);
  return M + (v - M) * (to - 2 * M) / (from - 2 * M);
}
const fx = (x: number) => (x <= PAGE_W ? axis(x, PAGE_W, model.PAGE_W) : model.PAGE_W + axis(x - PAGE_W, PAGE_W, model.PAGE_W));
const fy = (y: number) => axis(y, PAGE_H, model.PAGE_H);
function fit<T extends El>(els: T[]): T[] {
  if (model.PAGE_W === PAGE_W && model.PAGE_H === PAGE_H) return els;
  const isSquare = (e: El) => e.kind === "image" && Math.abs(e.w - e.h) < 2;
  // a lone square photo stays square; squares in a grid stretch with the grid
  const loneSquare = els.filter(isSquare).length === 1;
  return els.map((e) => {
    const x = fx(e.x), w = fx(e.x + e.w) - x;
    if (e.kind === "text") {
      const cy = fy(e.y + e.h / 2);
      const y = Math.max(0, Math.min(model.PAGE_H - e.h, cy - e.h / 2));
      return { ...e, x, w, y };
    }
    const y = fy(e.y), h = fy(e.y + e.h) - y;
    // a square stays square, centred where the stretched frame would be
    if (loneSquare && isSquare(e)) {
      const side = Math.min(w, h);
      return { ...e, x: x + (w - side) / 2, y: y + (h - side) / 2, w: side, h: side };
    }
    return { ...e, x, y, w, h };
  });
}

export type Template = {
  id: string;
  name: string;
  ref: string;                        // the page it comes from
  bg?: string;                        // suggested background
  group: "page" | "cover";
  set: "yours" | "extra";
  build: () => El[];
};

export type SpreadTemplate = {
  id: string;
  name: string;
  ref: string;
  build: () => { left: El[]; right: El[]; leftBg?: string; rightBg?: string };
};

export const TEMPLATES: Template[] = [
  // ---------------- covers ----------------
  {
    id: "cover-photo", name: "Photo cover", ref: "Rajastan 2026 cover", group: "cover", set: "yours",
    build: () => [
      img(0, 0, PAGE_W, PAGE_H),
      txt(M, 46, INNER, 54, "Your trip 2026", { size: 40, weight: 600, color: "#ffffff", leading: 1.1 }),
      txt(M, 100, INNER, 20, "Month 2026", { size: 11, weight: 600, color: "#ffffff" }),
    ],
  },
  {
    id: "cover-color", name: "Colour cover", ref: "Hardcover board", group: "cover", set: "yours",
    build: () => [
      txt(M, 46, INNER, 54, "Your trip 2026", { size: 40, weight: 600, color: "#ffffff", leading: 1.1 }),
      txt(M, 100, INNER, 20, "Month 2026", { size: 11, weight: 600, color: "#ffffff" }),
      img(M, 507, INNER, 285),
    ],
  },

  // ---------------- your pages ----------------
  { id: "photo-margin", name: "One photo", ref: "Hawa Mahal", group: "page", set: "yours",
    build: () => [img(M, M, INNER, PAGE_H - M * 2)] },
  { id: "full-bleed", name: "Full bleed", ref: "Jaipur from the hill", group: "page", set: "yours",
    build: () => [img(0, 0, PAGE_W, PAGE_H)] },
  { id: "framed-tall", name: "Framed tall", ref: "Jaipur at night", group: "page", set: "yours",
    build: () => [img(80, 70, 432, 701)] },
  { id: "photo-top", name: "Photo top", ref: "Har Ki Doon morning", group: "page", set: "yours",
    build: () => [img(M, M, INNER, 330)] },
  { id: "photo-caption-below", name: "Photo, caption below", ref: "Jharokha", group: "page", set: "yours",
    build: () => [img(M, M, INNER, 704), txt(M, 778, 300, 14, "Caption")] },
  { id: "caption-photo", name: "Caption, photo", ref: "Gate at old town", group: "page", set: "yours",
    build: () => [right(52, "Caption"), img(M, 89, INNER, 703)] },
  {
    id: "photo-captions", name: "Photo + notes", ref: "Pyaaz kachori at Samrat", group: "page", set: "yours", bg: RED,
    build: () => [
      img(M, M, INNER, 284),
      txt(M, 662, 220, 14, "City"),
      txt(M, 778, 220, 14, "7th Nov – 9th Nov"),
      right(766, "What you ate\nWhere you went"),
    ],
  },
  {
    id: "chapter", name: "Chapter opener", ref: "Hello Jodhpur", group: "page", set: "yours", bg: BLUE,
    build: () => [
      txt(M, 52, 220, 14, "Hello, city"),
      txt(M, 168, 220, 14, "10th Nov – 12th Nov"),
      right(168, "One line about it"),
      img(M, 507, INNER, 285),
    ],
  },
  { id: "two-stacked", name: "Two stacked", ref: "Mehrangarh Fort", group: "page", set: "yours",
    build: () => [img(M, M, INNER, 357), img(M, 435, INNER, 357)] },
  { id: "stacked-landscapes", name: "Two landscapes", ref: "Jantar Mantar walls", group: "page", set: "yours",
    build: () => [img(M, M, INNER, 325), img(M, 467, INNER, 325)] },
  {
    id: "stacked-spine", name: "Stacked to the spine", ref: "Tour for one (left)", group: "page", set: "yours",
    build: () => [img(M, 103, PAGE_W - M, 232), img(M, 335, PAGE_W - M, 232), txt(M, 762, 240, 28, "Tour for one\nPlace")],
  },
  {
    id: "photo-from-spine", name: "Photo from the spine", ref: "Tour for one (right)", group: "page", set: "yours",
    build: () => [img(0, 103, PAGE_W - M, 464), right(778, "Photo credit")],
  },
  { id: "tall-from-spine", name: "Tall from the spine", ref: "Jantar Mantar dial", group: "page", set: "yours",
    build: () => [img(0, M, PAGE_W - M, PAGE_H - M * 2)] },
  {
    id: "spine-left-caption", name: "To the spine + note", ref: "They weren't lying about the sweets", group: "page", set: "yours",
    build: () => [img(M, 113, PAGE_W - M, 378), txt(M, 766, 300, 28, "A note about it\nand one more line")],
  },
  {
    id: "spine-right-caption", name: "From the spine + note", ref: "@ Mohanji Mithaiwala", group: "page", set: "yours",
    build: () => [img(0, 113, PAGE_W - M, 378), right(766, "@ the place\nwhat happened")],
  },
  {
    id: "grid-4", name: "Grid of four", ref: "Jantar Mantar", group: "page", set: "yours",
    build: () => [
      img(M, M, 244, 244), img(301, M, 244, 244),
      img(M, 548, 244, 244), img(301, 548, 244, 244),
      txt(M, 404, INNER, 30, "Place name\na line about it", { align: "center" }),
    ],
  },
  {
    id: "pair-squares", name: "Two squares", ref: "One out of five", group: "page", set: "yours",
    build: () => [txt(M, 52, 220, 14, "A small note"), right(52, "Another note"), img(M, 299, 244, 244), img(301, 299, 244, 244)],
  },
  {
    id: "pair-landscapes", name: "Two side by side", ref: "Kachori trail", group: "page", set: "yours",
    build: () => [img(M, 340, 244, 163), img(301, 340, 244, 163), right(778, "A caption for both")],
  },
  { id: "small-square", name: "Small square", ref: "Mehrangarh detail", group: "page", set: "yours",
    build: () => [txt(M, 279, INNER, 14, "Caption", { align: "center" }), img(175, 299, 244, 244)] },
  { id: "small-square-below", name: "Square, caption below", ref: "Is some gaali of Jaipur", group: "page", set: "yours",
    build: () => [img(133, 194, 259, 241), txt(133, 447, 259, 14, "Caption")] },
  { id: "small-photo-right", name: "Small photo, right", ref: "I wanna hang out with him", group: "page", set: "yours",
    build: () => [txt(348, 431, 197, 28, "A small note\nabout them"), img(348, 476, 197, 197)] },
  { id: "small-landscape", name: "Small landscape", ref: "Rajasthan was my first solo trip", group: "page", set: "yours",
    build: () => [img(175, 340, 245, 163)] },
  { id: "landscape", name: "Landscape", ref: "Galta Ji Mandir", group: "page", set: "yours",
    build: () => [img(M, 248, INNER, 346), txt(M, 610, INNER, 28, "Place name\nsomething you noticed")] },
  { id: "landscape-caption-above", name: "Caption, landscape", ref: "My favourite", group: "page", set: "yours",
    build: () => [txt(68, 248, 459, 14, "my favourite", { align: "center" }), img(68, 274, 459, 294)] },
  { id: "colour-square", name: "Colour + square", ref: "Jaipur, the people", group: "page", set: "yours", bg: PINK,
    build: () => [img(149, 272, 297, 297)] },
  { id: "colour-square-caption", name: "Colour + square + caption", ref: "Known face in an unknown city", group: "page", set: "yours", bg: RED,
    build: () => [img(170, 293, 255, 255), txt(M, 560, INNER, 14, "Caption", { align: "center", color: "#ffffff" })] },
  { id: "colour-photo", name: "Colour + photo", ref: "Jaipur rooftops", group: "page", set: "yours", bg: BLUE,
    build: () => [img(77, 279, 441, 284)] },
  {
    id: "colour-box-text", name: "Colour note", ref: "Not one thing I'd change", group: "page", set: "yours",
    build: () => [box(149, 272, 297, 298, PINK), txt(165, 288, 265, 266, "A longer note, in its own coloured square.", { size: 8, align: "center", valign: "middle", color: "#ffffff" })],
  },
  {
    id: "photo-note", name: "Photo + note box", ref: "Monkeys at Amer", group: "page", set: "yours",
    build: () => [img(0, 0, PAGE_W, PAGE_H), box(160, 340, 275, 150), txt(172, 352, 251, 126, "A longer note that sits on top of the photo.", { size: 8, align: "center", valign: "middle" })],
  },
  {
    id: "photo-colour-note", name: "Photo + colour note", ref: "A night of poker", group: "page", set: "yours",
    build: () => [img(0, 0, PAGE_W, PAGE_H), box(78, 279, 440, 284, BLUE), txt(98, 299, 400, 244, "A note on a colour block over the photo.", { size: 7.5, align: "center", valign: "middle", color: "#ffffff" })],
  },
  {
    id: "photo-square-note", name: "Photo + square note", ref: "Diwali away from home", group: "page", set: "yours",
    build: () => [img(0, 0, PAGE_W, PAGE_H), box(133, 194, 259, 241), txt(145, 206, 235, 217, "A short note", { size: 8, align: "center", valign: "middle" })],
  },
  { id: "photo-window", name: "Photo + window", ref: "Blue doorway", group: "page", set: "yours",
    build: () => [img(0, 0, PAGE_W, PAGE_H), box(348, 476, 197, 197)] },
  {
    id: "film-strip", name: "Film strip", ref: "He is having fun i promise", group: "page", set: "yours",
    build: () => {
      const out: El[] = [];
      for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) out.push(img(M + c * 100, 160 + r * 77, 95, 58));
      out.push(txt(M, 703, INNER, 14, "A caption for the strip", { align: "center" }));
      return out;
    },
  },
  {
    id: "grid-9", name: "Contact sheet", ref: "Har Ki Doon trail", group: "page", set: "yours",
    build: () => {
      const s = 155, g = 15, top = 150;
      const out: El[] = [];
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out.push(img(M + c * (s + g), top + r * (s + g), s, s));
      out.push(txt(M, top + 3 * (s + g) + 10, INNER, 14, "A caption for the set", { align: "center" }));
      return out;
    },
  },
  { id: "words", name: "Words", ref: "Rajasthan was my first solo trip", group: "page", set: "yours",
    build: () => [txt(90, 300, PAGE_W - 180, 240, "Write something here.\n\nA few lines about the trip.", { size: 10, align: "center", valign: "middle", leading: 1.5 })] },
  { id: "blank", name: "Blank", ref: "Endpaper", group: "page", set: "yours", build: () => [] },

];

// Layouts that use both pages of a spread; photos may run across the spine.
// Elements live on the left page with x up to 1190.
export const SPREAD_TEMPLATES: SpreadTemplate[] = [
  {
    id: "across-spine", name: "Across the spine", ref: "Galta Ji Mandir",
    build: () => ({
      left: [img(252, 114, 694, 614), txt(M, 660, 190, 14, "Place name"), txt(M, 706, 190, 28, "a thought about it")],
      right: [],
    }),
  },
  {
    id: "panorama", name: "Panorama", ref: "Editorial",
    build: () => ({
      left: [img(M, 190, PAGE_W * 2 - M * 2, 460), txt(M, 680, 300, 28, "Where this was\nwhen")],
      right: [right(680, "One more line")],
    }),
  },
  {
    id: "full-spread", name: "Full-bleed spread", ref: "Editorial",
    build: () => ({ left: [img(0, 0, PAGE_W * 2, PAGE_H)], right: [] }),
  },
  {
    // one photo: full bleed on the right with a coloured box on it; the piece under the box
    // appears on the coloured left page, in the same spot
    id: "cut-out", name: "Cut-out", ref: "Jodhpur was not what I expected",
    build: () => {
      const photo = img(0, 0, PAGE_W, PAGE_H);
      const hole = box(76, 281, 440, 285, PINK);
      const piece: ImageEl = { ...img(76, 281, 440, 285), cut: { img: photo.id, box: hole.id } };
      return {
        left: [piece],
        right: [photo, hole, txt(96, 301, 400, 245, "A note that sits where the photo was cut out.", { size: 8, align: "center", valign: "middle", color: "#ffffff" })],
        leftBg: PINK,
      };
    },
  },
];

for (const t of TEMPLATES) { const b = t.build; t.build = () => fit(b()); }
for (const t of SPREAD_TEMPLATES) {
  const b = t.build;
  t.build = () => { const r = b(); return { ...r, left: fit(r.left), right: fit(r.right) }; };
}

export const templateById = (id: string) => TEMPLATES.find((t) => t.id === id);

// Map a fresh layout onto existing content: photos and words carry over in order.
function carryOver(fresh: El[], old: El[], bg: string): El[] {
  const oldImgs = old.filter((e): e is ImageEl => e.kind === "image" && !!e.asset);
  const oldTxts = old.filter((e): e is TextEl => e.kind === "text");
  let ii = 0, ti = 0;
  const dark = isDark(bg);
  return fresh.map((e) => {
    if (e.kind === "image" && !e.cut && oldImgs[ii]) {
      const o = oldImgs[ii++];
      return { ...e, asset: o.asset, zoom: 1, fx: o.fx, fy: o.fy };
    }
    if (e.kind === "text") {
      const o = oldTxts[ti++];
      const onBox = e.color === "#ffffff";
      return { ...e, text: o ? o.text : e.text, font: o?.font ?? e.font, color: onBox ? e.color : dark ? "#ffffff" : "#1b1b1b" };
    }
    return e;
  });
}

export function applyTemplate(page: Page, t: Template): Page {
  // covers always sit on the hardcover colour; pages take the layout's colour or white
  const bg = t.group === "cover" ? page.bg : t.bg ?? (page.template === t.id ? page.bg : "#ffffff");
  return { ...page, template: t.id, bg, els: carryOver(t.build(), page.els, bg) };
}

export function applySpreadTemplate(left: Page, rightPage: Page, t: SpreadTemplate): [Page, Page] {
  const { left: l, right: r, leftBg = "#ffffff", rightBg = "#ffffff" } = t.build();
  const all = [...left.els, ...rightPage.els];
  const lEls = carryOver(l, all, "#ffffff");
  const used = lEls.filter((e) => e.kind === "image" && e.asset).length;
  const usedT = lEls.filter((e) => e.kind === "text").length;
  const rest = [...all.filter((e) => e.kind === "image" && e.asset).slice(used), ...all.filter((e) => e.kind === "text").slice(usedT)];
  return [
    { ...left, template: `spread:${t.id}`, bg: leftBg, els: lEls },
    { ...rightPage, template: `spread:${t.id}`, bg: rightBg, els: carryOver(r, rest, rightBg) },
  ];
}

// Put a page's layout back the way the template had it: every layout piece returns to its
// original place, size and style. Photos (with crops) and words stay; text boxes the person
// added themselves stay too.
function restore(fresh: El[], current: El[]): El[] {
  const pool = (k: El["kind"]) => current.filter((e) => e.kind === k && !(e as { free?: boolean }).free);
  const imgs = pool("image") as ImageEl[], txts = pool("text") as TextEl[];
  let ii = 0, ti = 0;
  const out = fresh.map((e) => {
    if (e.kind === "image" && !e.cut) { const o = imgs[ii++]; return o ? { ...e, asset: o.asset, fx: o.fx, fy: o.fy, zoom: o.zoom } : e; }
    if (e.kind === "text") { const o = txts[ti++]; return o ? { ...e, text: o.text } : e; }
    return e;
  });
  return [...out, ...current.filter((e) => (e as { free?: boolean }).free)];
}

export function revertPage(page: Page, title = ""): Page {
  if (page.template === "back") {
    const fresh = backCover(title, page.bg);
    return { ...page, els: restore(fresh.els, page.els) };
  }
  const t = templateById(page.template);
  if (!t) return page;
  const fresh = t.build();
  const bg = t.group === "cover" ? page.bg : t.bg ?? "#ffffff";
  const dark = isDark(bg);
  const els = restore(fresh, page.els).map((e) =>
    e.kind === "text" && !e.free && e.color !== "#ffffff" ? { ...e, color: dark ? "#ffffff" : "#1b1b1b" } : e);
  return { ...page, bg, els };
}

export function revertSpread(left: Page, rightPage: Page): [Page, Page] {
  const t = SPREAD_TEMPLATES.find((s) => `spread:${s.id}` === left.template);
  if (!t) return [left, rightPage];
  const { left: l, right: r, leftBg = "#ffffff", rightBg = "#ffffff" } = t.build();
  return [{ ...left, bg: leftBg, els: restore(l, left.els) }, { ...rightPage, bg: rightBg, els: restore(r, rightPage.els) }];
}

export function newPage(templateId: string): Page {
  const t = templateById(templateId)!;
  return applyTemplate({ id: uid(), template: "", bg: "#ffffff", els: [] }, t);
}

// a free text box, for adding words anywhere
export function freeText(bg: string): TextEl {
  return fit([txt(147, 400, 300, 40, "Your text", { size: 14, align: "center", valign: "middle", color: isDark(bg) ? "#ffffff" : "#1b1b1b", free: true })])[0];
}

// the back cover is generated from the title and board colour
export function backCover(title: string, board: string): Page {
  return {
    id: "back", template: "back", bg: board,
    els: fit([
      txt(M, 52, INNER, 14, "", { color: "#ffffff" }),
      txt(M, PAGE_H - 110, INNER, 30, title, { size: 22, weight: 600, color: "#ffffff" }),
      txt(M, PAGE_H - 78, INNER, 14, "", { color: "#ffffff" }),
    ]),
  };
}

