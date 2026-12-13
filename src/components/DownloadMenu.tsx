import { useEffect, useRef, useState } from "react";
import type { Magazine } from "../lib/model";

// One Download button with the three ways to take a magazine with you.
const OPTIONS = [
  { id: "print", title: "Print file", note: "PDF · single pages at your paper size, ready to print" },
  { id: "book", title: "Book preview", note: "PDF · each page is a spread, like the open book" },
  { id: "video", title: "Flip video", note: "MP4 · the book turning page by page" },
] as const;
type Kind = (typeof OPTIONS)[number]["id"];

export function DownloadMenu({ mag, before, className = "btn small" }: {
  mag: Magazine;
  before?: () => Promise<void>;   // e.g. save pending edits first
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const busy = !!status && !status.startsWith("Couldn't");

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener("pointerdown", close);
    return () => removeEventListener("pointerdown", close);
  }, [open]);

  const run = async (kind: Kind) => {
    setOpen(false);
    try {
      await before?.();
      if (kind === "video") {
        setStatus("Making video…");
        const { makeFlipVideo } = await import("../lib/flipVideo");
        const { downloadFile } = await import("../lib/pdf");
        const file = await makeFlipVideo(mag, (p) => setStatus(`Making video ${Math.round(p * 100)}%`));
        downloadFile(file);
      } else {
        setStatus("Making PDF…");
        const { exportPdf } = await import("../lib/pdf");
        await exportPdf(mag, (d, t) => setStatus(`Making PDF ${d}/${t}`), kind);
      }
      setStatus(null);
    } catch (e) {
      console.error(e);
      setStatus("Couldn't make it — try again");
      setTimeout(() => setStatus(null), 3000);
    }
  };

  return (
    <div className="dl" ref={ref}>
      <button className={className} disabled={busy} onClick={() => setOpen(!open)}>{status ?? "Download"}</button>
      {open && (
        <div className="dl-menu" role="menu">
          {OPTIONS.map((o) => (
            <button key={o.id} role="menuitem" className="dl-opt" onClick={() => run(o.id)}>
              <span>{o.title}</span>
              <small>{o.note}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
