// Makes an MP4 of the magazine flipping page by page — rendered frame by frame on a canvas
// from the magazine itself (no screen recording) and encoded in the browser with WebCodecs.
import { Muxer, ArrayBufferTarget } from "mp4-muxer";
import { Magazine, PAGE_H, PAGE_W, ghostsFor, facingRightOf, PaperSize, sizeOf, shapeOf, orientationOf, paperOf } from "./model";
import { loadFonts, loadPhotos, pageCanvas } from "./pageRaster";

const W = 1920, H = 1080, FPS = 30;
// The book's size on screen follows its paper size — an A3 fills the frame, an A6 is pocket-sized —
// so set by setSize() before anything is drawn.
const SCREEN_H: Record<PaperSize, number> = { A3: 960, A4: 750, A5: 550, A6: 400 };
let PW = 595, PH = 842;   // a page on screen
let RES = 1.6;            // pages are drawn sharper than shown
let OH = 13;              // hardcover overhang
let TOP = Math.round((H - PH) / 2);
function setSize(m: Magazine) {
  shapeOf(m);
  // the page's long edge follows the paper size; landscape books are a little smaller so the
  // open spread still fits the frame
  const long = SCREEN_H[sizeOf(m)] * (orientationOf(m) === "landscape" ? 0.85 : 1);
  [PW, PH] = PAGE_W > PAGE_H ? [Math.round(long), Math.round(long * PAGE_H / PAGE_W)] : [Math.round(long * PAGE_W / PAGE_H), Math.round(long)];
  RES = 960 / PW;
  OH = Math.max(7, Math.round(PW * 0.022));
  TOP = Math.round((H - PH) / 2);
}
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

type Face = HTMLCanvasElement;
type Leaf = { front: Face; back: Face; board: boolean };

function solid(color: string) {
  const c = document.createElement("canvas");
  c.width = Math.round(PW * RES); c.height = Math.round(PH * RES);
  const x = c.getContext("2d")!; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
  return c;
}

async function buildLeaves(m: Magazine): Promise<Leaf[]> {
  await loadFonts(m);
  const photos = await loadPhotos(m);
  const pc = (i: number) => pageCanvas(m.pages[i], PW * RES, m, photos, { ghosts: ghostsFor(m, i), facing: facingRightOf(m, i) });
  const leaves: Leaf[] = [{ front: pageCanvas(m.cover, PW * RES, m, photos), back: solid(m.board), board: true }];
  for (let i = 0; i < m.pages.length; i += 2) leaves.push({ front: pc(i), back: m.pages[i + 1] ? pc(i + 1) : solid("#ffffff"), board: false });
  leaves.push({ front: solid("#ffffff"), back: pageCanvas(m.back, PW * RES, m, photos), board: true });
  Object.values(photos).forEach((b) => b.close());
  return leaves;
}

// the stage: the site's warm paper background with a soft light from above
async function stage(m: Magazine) {
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d")!;
  x.fillStyle = "#efede8"; x.fillRect(0, 0, W, H);
  const g = x.createRadialGradient(W / 2, H * 0.42, 50, W / 2, H * 0.5, W * 0.7);
  g.addColorStop(0, "rgba(255,255,255,0.55)"); g.addColorStop(1, "rgba(0,0,0,0.06)");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // the paper size, quietly in the corner: "A5" over "148 × 210 mm"
  const size = sizeOf(m);
  await Promise.all([document.fonts.load('600 34px "General Sans"'), document.fonts.load('400 19px "General Sans"')]);
  x.textBaseline = "alphabetic";
  x.fillStyle = "#1b1b1b"; x.font = '600 34px "General Sans"'; x.fillText(size, 64, H - 84);
  x.fillStyle = "#8a8780"; x.font = '400 19px "General Sans"'; x.fillText(paperOf(m).mm + (orientationOf(m) === "landscape" ? " · landscape" : ""), 64, H - 54);
  return c;
}

type Timeline = { k: number; turning: number; p: number }[];
function timeline(n: number): Timeline {
  const frames: Timeline = [];
  const hold = (k: number, secs: number) => { for (let i = 0; i < secs * FPS; i++) frames.push({ k, turning: -1, p: 0 }); };
  hold(0, 1.2);
  for (let i = 0; i < n; i++) {
    const board = i === 0 || i === n - 1;
    const len = Math.round((board ? 1.05 : 0.9) * FPS);
    for (let f = 1; f <= len; f++) frames.push({ k: i, turning: i, p: f / len });
    hold(i + 1, i === n - 1 ? 1.6 : i === 0 ? 1.0 : 1.35);
  }
  return frames;
}

function drawFrame(ctx: CanvasRenderingContext2D, bg: HTMLCanvasElement, leaves: Leaf[], board: string, st: Timeline[number]) {
  const n = leaves.length;
  const { k, turning, p } = st;
  const e = turning >= 0 ? ease(p) : 0;
  // how closed the book is at the front / back (it slides so the closed cover sits centred)
  const closedFront = turning === 0 ? 1 - e : k === 0 ? 1 : 0;
  const closedBack = turning === n - 1 ? e : k === n ? 1 : 0;
  const spine = W / 2 - (PW / 2) * closedFront + (PW / 2) * closedBack;
  ctx.drawImage(bg, 0, 0);

  // boards (the coloured hardcover rim) only once they're lying flat
  const leftPresent = k >= 1;
  const rightPresent = k < n - 1 || (k === n - 1 && turning !== n - 1);
  const shadowed = (fn: () => void) => {
    ctx.save();
    ctx.shadowColor = "rgba(40,30,20,0.30)"; ctx.shadowBlur = 55; ctx.shadowOffsetY = 26;
    fn();
    ctx.restore();
  };
  ctx.fillStyle = board;
  if (leftPresent) shadowed(() => roundRect(ctx, spine - PW - OH, TOP - OH, PW + OH, PH + OH * 2, 6, "left"));
  if (rightPresent) shadowed(() => roundRect(ctx, spine, TOP - OH, PW + OH, PH + OH * 2, 6, "right"));
  // the closed front cover casts its own shadow
  if (k === 0 && turning < 0) shadowed(() => { ctx.fillStyle = board; ctx.fillRect(spine, TOP, PW, PH); });

  // pages lying flat
  const leftFace = turning >= 0 ? (turning >= 1 ? leaves[turning - 1].back : null) : k >= 1 ? leaves[k - 1].back : null;
  const rightFace = turning >= 0 ? (turning + 1 < n ? leaves[turning + 1].front : null) : k < n ? leaves[k].front : null;
  const leftIsBoard = turning >= 0 ? turning === 1 : k === 1;
  const rightIsBoard = turning >= 0 ? turning + 1 === n - 1 : k === n - 1;
  if (leftFace && !(k === n && turning < 0 && false)) drawFlat(ctx, leftFace, spine - PW, "left", leftIsBoard && k >= 1 ? board : null);
  if (rightFace) drawFlat(ctx, rightFace, spine, "right", rightIsBoard ? board : null);
  // closed back cover sits on the left
  if (k === n && turning < 0) drawFlat(ctx, leaves[n - 1].back, spine - PW, "cover", null);
  if (k === 0 && turning < 0) drawFlat(ctx, leaves[0].front, spine, "cover", null);

  // the page in the air
  if (turning >= 0) {
    const theta = e * Math.PI;
    const c = Math.cos(theta), s = Math.sin(theta);
    const leaf = leaves[turning];
    const face = c >= 0 ? leaf.front : leaf.back;
    const width = PW * Math.abs(c);
    // shadow it casts on the page underneath — only where there is a page to fall on,
    // and never past that page's edge
    const under = c >= 0 ? rightFace : leftFace;
    if (under) {
      ctx.save();
      ctx.beginPath(); ctx.rect(c >= 0 ? spine : spine - PW, TOP, PW, PH); ctx.clip();
      const edge = c >= 0 ? spine + width : spine - width;
      const g = ctx.createLinearGradient(edge, 0, c >= 0 ? edge + (90 * PW / 595) * s : edge - (90 * PW / 595) * s, 0);
      g.addColorStop(0, `rgba(0,0,0,${0.22 * s})`); g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(c >= 0 ? edge : edge - (90 * PW / 595) * s, TOP, (90 * PW / 595) * s, PH);
      ctx.restore();
    }
    // draw the face in thin vertical strips that lift toward us (a page curling in 3D).
    // ~3px strips with a 1px overlap: no seams, a smooth top and bottom edge.
    const fw = face.width, fh = face.height;
    const strips = Math.max(2, Math.ceil(width / 3));
    const LIFT = 0.09;
    for (let i = 0; i < strips; i++) {
      const f0 = i / strips, f1 = (i + 1) / strips;
      const h = PH * (1 + LIFT * s * ((f0 + f1) / 2));
      const y = TOP - (h - PH) / 2;
      const sx = c >= 0 ? f0 * fw : (1 - f1) * fw;   // right pages hinge on their left edge, left pages on their right
      const sw = (f1 - f0) * fw;
      const dx = c >= 0 ? spine + f0 * width : spine - f1 * width;
      ctx.drawImage(face, sx, 0, sw, fh, dx, y, (f1 - f0) * width + 1, h);
    }
    // one smooth light-to-shade gradient over the whole curling page (no banding)
    if (s > 0.01 && width > 1) {
      const far = c >= 0 ? spine + width : spine - width;
      const d = PH * LIFT * s / 2;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(spine, TOP); ctx.lineTo(far, TOP - d); ctx.lineTo(far, TOP + PH + d); ctx.lineTo(spine, TOP + PH);
      ctx.closePath();
      const g = ctx.createLinearGradient(spine, 0, far, 0);
      g.addColorStop(0, `rgba(0,0,0,${0.24 * s})`);
      g.addColorStop(0.5, `rgba(0,0,0,${0.12 * s})`);
      g.addColorStop(1, `rgba(0,0,0,${0.05 * s})`);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.restore();
    }
    if (leaf.board) { // board edge
      ctx.fillStyle = board;
      ctx.fillRect(c >= 0 ? spine + width - 2 : spine - width, TOP - OH * 0.6, 2.5, PH + OH * 1.2);
    }
  }
}

function drawFlat(ctx: CanvasRenderingContext2D, face: Face, x: number, side: "left" | "right" | "cover", endpaperOn: string | null) {
  ctx.drawImage(face, x, TOP, PW, PH);
  if (side === "cover") {
    // hinge groove + a little light on the board
    ctx.fillStyle = "rgba(0,0,0,0.16)"; ctx.fillRect(x + PW * 0.032, TOP, 2, PH);
    ctx.fillStyle = "rgba(255,255,255,0.18)"; ctx.fillRect(x + PW * 0.032 + 2, TOP, 1, PH);
    return;
  }
  // gutter shading toward the spine
  const gw = 54 * PW / 595;
  const g = side === "right" ? ctx.createLinearGradient(x, 0, x + gw, 0) : ctx.createLinearGradient(x + PW, 0, x + PW - gw, 0);
  g.addColorStop(0, "rgba(0,0,0,0.14)"); g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(side === "right" ? x : x + PW - gw, TOP, gw, PH);
  void endpaperOn;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, side: "left" | "right") {
  ctx.beginPath();
  if (side === "right") ctx.roundRect(x, y, w, h, [0, r, r, 0]);
  else ctx.roundRect(x, y, w, h, [r, 0, 0, r]);
  ctx.fill();
}

const CODECS = ["avc1.640028", "avc1.4d0028", "avc1.42e028"];

export async function makeFlipVideo(m: Magazine, onProgress?: (p: number) => void): Promise<File> {
  setSize(m);
  const leaves = await buildLeaves(m);
  const bg = await stage(m);
  const frames = timeline(leaves.length);
  const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  const name = `${m.title.replace(/[^\w\- ]+/g, "").trim() || "magazine"} – flip.mp4`;

  // fast path: WebCodecs → real MP4 (Chrome, Edge, Safari 17+)
  if ("VideoEncoder" in window) {
    let codec = "";
    for (const c of CODECS) {
      const ok = await VideoEncoder.isConfigSupported({ codec: c, width: W, height: H, bitrate: 10_000_000, framerate: FPS }).catch(() => null);
      if (ok?.supported) { codec = c; break; }
    }
    if (codec) {
      const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: "avc", width: W, height: H }, fastStart: "in-memory" });
      let failed: unknown = null;
      const encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { failed = e; } });
      encoder.configure({ codec, width: W, height: H, bitrate: 10_000_000, framerate: FPS });
      for (let i = 0; i < frames.length; i++) {
        if (failed) throw failed;
        drawFrame(ctx, bg, leaves, m.board, frames[i]);
        const vf = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
        encoder.encode(vf, { keyFrame: i % (FPS * 2) === 0 });
        vf.close();
        if (encoder.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 0));
        if (i % 10 === 0) { onProgress?.(i / frames.length); await new Promise((r) => setTimeout(r, 0)); }
      }
      await encoder.flush();
      muxer.finalize();
      onProgress?.(1);
      return new File([muxer.target.buffer], name, { type: "video/mp4" });
    }
  }

  // fallback: record the canvas in real time (WebM where MP4 recording isn't available)
  const type = ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t)) ?? "video/webm";
  const stream = canvas.captureStream(FPS);
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 10_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (ev) => ev.data.size && chunks.push(ev.data);
  const done = new Promise<void>((r) => (rec.onstop = () => r()));
  rec.start();
  for (let i = 0; i < frames.length; i++) {
    drawFrame(ctx, bg, leaves, m.board, frames[i]);
    if (i % 10 === 0) onProgress?.(i / frames.length);
    await new Promise((r) => setTimeout(r, 1000 / FPS));
  }
  rec.stop();
  await done;
  onProgress?.(1);
  const ext = type.includes("mp4") ? "mp4" : "webm";
  return new File(chunks, name.replace(/\.mp4$/, `.${ext}`), { type: type.split(";")[0] });
}
