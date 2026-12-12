// Soft, synthesized page-turn sound (same as the travel-books site). No audio files.
const reduce = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let out: GainNode | null = null;
let on = true;
try { on = localStorage.getItem("studio-sound") !== "off"; } catch { /* private mode */ }

function init() {
  if (ctx) return ctx;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass"; lp.frequency.value = 1800; lp.Q.value = 0.3;
  out = ctx.createGain(); out.gain.value = 0.55;
  out.connect(lp).connect(ctx.destination);
  const len = ctx.sampleRate * 2;
  noise = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noise.getChannelData(0);
  let b = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    b = 0.9 * b + 0.1 * w;
    d[i] = w * 0.55 + b * 1.6;
  }
  return ctx;
}

function burst(t: number, dur: number, f0: number, f1: number, q: number, peak: number, attack: number, type: BiquadFilterType = "bandpass") {
  const c = ctx!;
  const src = c.createBufferSource();
  src.buffer = noise;
  const f = c.createBiquadFilter();
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(out!);
  src.start(t, Math.random() * 1.5, dur + 0.05);
}

function thud(t: number, vol: number) {
  const c = ctx!;
  const o = c.createOscillator();
  const g = c.createGain();
  o.frequency.setValueAtTime(90, t);
  o.frequency.exponentialRampToValueAtTime(45, t + 0.2);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.14 * vol, t + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
  o.connect(g).connect(out!);
  o.start(t); o.stop(t + 0.4);
  burst(t, 0.2, 500, 200, 0.5, 0.07 * vol, 0.02, "lowpass");
}

export const Sound = {
  get on() { return on; },
  flip(kind: "paper" | "board" = "paper", dur = 900, vol = 1) {
    if (!on || reduce || !init()) return;
    if (ctx!.state === "suspended") ctx!.resume();
    const t = ctx!.currentTime + 0.01, s = dur / 1000, j = 0.9 + Math.random() * 0.2;
    if (kind === "board") {
      burst(t, s * 0.75, 250 * j, 600 * j, 0.4, 0.06 * vol, s * 0.4);
      thud(t + s * 0.78, vol);
    } else {
      burst(t, s * 0.8, 450 * j, 1100 * j, 0.35, 0.07 * vol, s * 0.4);
      burst(t + s * 0.72, 0.28, 600 * j, 250, 0.4, 0.025 * vol, 0.04, "lowpass");
    }
  },
  toggle() {
    on = !on;
    try { localStorage.setItem("studio-sound", on ? "on" : "off"); } catch { /* ignore */ }
    if (on) { init(); ctx?.resume(); }
    return on;
  },
};
