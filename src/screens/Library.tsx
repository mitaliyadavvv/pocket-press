import { useEffect, useState } from "react";
import { go } from "../lib/router";
import { assetUrl, deleteMag, listMags, MagSummary } from "../lib/store";
import { SizePicker } from "../components/SizePicker";
import { ConfirmButton } from "../components/ConfirmButton";

export function Library() {
  const [mags, setMags] = useState<MagSummary[] | null>(null);
  const [picking, setPicking] = useState(false);
  const [covers, setCovers] = useState<Record<string, string>>({});

  const refresh = async () => {
    const list = await listMags();
    setMags(list);
    const c: Record<string, string> = {};
    for (const m of list) if (m.coverAsset) { const u = await assetUrl(m.coverAsset); if (u) c[m.id] = u; }
    setCovers(c);
  };
  useEffect(() => { refresh(); }, []);

  const remove = async (m: MagSummary) => {
    await deleteMag(m.id);
    refresh();
  };

  return (
    <div className="library">
      <header className="top">
        <a className="mark" href="#/">pocket press</a>
        <nav className="top-right"><span className="muted">Saved in this browser</span></nav>
      </header>
      <main className="lib-grid">
        <button className="lib-new" onClick={() => setPicking(true)}>
          <span>+</span>New magazine
        </button>
        {mags?.map((m) => (
          <div key={m.id} className="lib-item">
            <button className={`lib-cover ${m.orientation === "landscape" ? "wide" : ""}`} style={{ background: m.board }} onClick={() => go(`edit/${m.id}`)}>
              {covers[m.id] && <img src={covers[m.id]} alt="" />}
            </button>
            <div className="lib-meta">
              <span className="lib-title">{m.title} <span className="size-tag">{m.size ?? "A4"}{m.orientation === "landscape" ? " wide" : ""}</span></span>
              <span className="muted">{new Date(m.updatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>
            </div>
            <div className="lib-actions">
              <a className="link" href={`#/view/${m.id}`}>View</a>
              <ConfirmButton className="link" label="Delete" confirmLabel="Click to delete" onConfirm={() => remove(m)} />
            </div>
          </div>
        ))}
      </main>
      {picking && <SizePicker onClose={() => setPicking(false)} />}
    </div>
  );
}
