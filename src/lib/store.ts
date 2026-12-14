import { get, set, del } from "idb-keyval";
import { Magazine, Page, Asset, ImageEl, uid, PAGE_W, PAGE_H, PaperSize, Orientation, setShape } from "./model";
import { newPage, backCover, templateById, applyTemplate } from "./templates";

// Everything lives in this browser (IndexedDB) for now; accounts + cloud come later.
//   mags          -> MagSummary[]   (the library list)
//   mag:<id>      -> Magazine
//   asset:<id>    -> Blob           (a photo, already downsized)
export type MagSummary = { id: string; title: string; board: string; coverAsset?: string; size?: PaperSize; orientation?: Orientation; updatedAt: number };

export async function listMags(): Promise<MagSummary[]> {
  return ((await get("mags")) as MagSummary[] | undefined) ?? [];
}

export async function loadMag(id: string): Promise<Magazine | null> {
  return ((await get(`mag:${id}`)) as Magazine | undefined) ?? null;
}

const coverAssetOf = (m: Magazine): string | undefined => {
  for (const e of m.cover.els) if (e.kind === "image" && e.asset) return e.asset;
  return undefined;
};

export async function saveMag(m: Magazine) {
  m.updatedAt = Date.now();
  await set(`mag:${m.id}`, m);
  const list = (await listMags()).filter((x) => x.id !== m.id);
  list.unshift({ id: m.id, title: m.title, board: m.board, coverAsset: coverAssetOf(m), size: m.size, orientation: m.orientation, updatedAt: m.updatedAt });
  await set("mags", list);
}

export async function deleteMag(id: string) {
  const m = await loadMag(id);
  if (m) for (const a of Object.keys(m.assets)) await del(`asset:${a}`);
  await del(`mag:${id}`);
  await set("mags", (await listMags()).filter((x) => x.id !== id));
}

export function newMagazine(title = "Untitled trip", size: PaperSize = "A4", orientation: Orientation = "portrait"): Magazine {
  setShape(orientation);   // layouts are fitted to this page shape
  const board = "#b80000";
  const cover = applyTemplate({ id: "cover", template: "", bg: board, els: [] }, templateById("cover-photo")!);
  // title page, then a few spreads to start from
  const pages: Page[] = [
    newPage("words"),
    newPage("photo-margin"), newPage("photo-captions"),
    newPage("grid-4"), newPage("pair-squares"),
    newPage("full-bleed"), newPage("words"),
  ];
  pages[0].els.forEach((e) => { if (e.kind === "text") e.text = `${title}\n\nwhere · when · who`; });
  // keep an even count so the last page sits opposite the inside back cover
  if (pages.length % 2) pages.push(newPage("blank"));
  return {
    id: uid(), title, size, orientation, board, cover, pages,
    back: backCover(title, board),
    assets: {}, createdAt: Date.now(), updatedAt: Date.now(),
  };
}

// ---------- photos ----------
const urls = new Map<string, string>();

export async function assetUrl(id: string): Promise<string | null> {
  if (urls.has(id)) return urls.get(id)!;
  const blob = (await get(`asset:${id}`)) as Blob | undefined;
  if (!blob) return null;
  const u = URL.createObjectURL(blob);
  urls.set(id, u);
  return u;
}

export async function assetBlob(id: string): Promise<Blob | null> {
  return ((await get(`asset:${id}`)) as Blob | undefined) ?? null;
}

// Long edge of a full A4 page at 300 dpi: 842pt / 72 * 300 ≈ 3508px. Plenty for print.
const MAX_EDGE = 3508;

export async function importPhoto(file: File): Promise<{ id: string; asset: Asset; url: string }> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
  const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const blob: Blob = await new Promise((r) => canvas.toBlob((b) => r(b!), "image/jpeg", 0.9));
  const id = uid();
  await set(`asset:${id}`, blob);
  const url = URL.createObjectURL(blob);
  urls.set(id, url);
  return { id, asset: { w, h }, url };
}

// Where an image sits inside its frame: covers the frame at zoom 1, crop chosen by fx/fy.
// Shared by the editor, the flipbook and the PDF so crops always match.
export function placeImage(a: Asset, fw: number, fh: number, zoom: number, fx: number, fy: number) {
  const s = Math.max(fw / a.w, fh / a.h) * zoom;
  const w = a.w * s, h = a.h * s;
  return { w, h, x: (fw - w) * fx, y: (fh - h) * fy };
}

// What a photo frame actually shows: its own photo, or — for a cut-out — the part of the
// facing page's photo under the coloured box (the frame then takes the box's place and size).
// Used by the editor, the flipbook and the PDF.
export type ImageView = {
  x: number; y: number; w: number; h: number;                 // frame on the page
  asset?: string;
  place?: { x: number; y: number; w: number; h: number };     // photo, relative to the frame
  cut?: boolean;
};
export function imageView(el: ImageEl, assets: Record<string, Asset>, facing?: Page): ImageView {
  if (el.cut) {
    const src = facing?.els.find((e): e is ImageEl => e.id === el.cut!.img && e.kind === "image");
    const box = facing?.els.find((e) => e.id === el.cut!.box);
    const frame = box ? { x: box.x, y: box.y, w: box.w, h: box.h } : { x: el.x, y: el.y, w: el.w, h: el.h };
    if (!src?.asset || !assets[src.asset]) return { ...frame, cut: true };
    const p = placeImage(assets[src.asset], src.w, src.h, src.zoom, src.fx, src.fy);
    return { ...frame, cut: true, asset: src.asset, place: { x: src.x + p.x - frame.x, y: src.y + p.y - frame.y, w: p.w, h: p.h } };
  }
  const frame = { x: el.x, y: el.y, w: el.w, h: el.h };
  if (!el.asset || !assets[el.asset]) return frame;
  return { ...frame, asset: el.asset, place: placeImage(assets[el.asset], el.w, el.h, el.zoom, el.fx, el.fy) };
}

export { PAGE_W, PAGE_H };
