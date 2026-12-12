import { useEffect, useState } from "react";
import { go } from "../lib/router";
import { assetUrl, deleteMag, listMags, MagSummary } from "../lib/store";
import { startMagazine } from "./Landing";
import { ConfirmButton } from "../components/ConfirmButton";

export function Library() {
  const [mags, setMags] = useState<MagSummary[] | null>(null);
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
        <a className="mark" href="#/">Digital Copies Studio</a>
        <nav className="top-right"><span className="muted">Saved in this browser</span></nav>
      </header>
      <main className="lib-grid">
        <button className="lib-new" onClick={startMagazine}>
          <span>+</span>New magazine
        </button>
        {mags?.map((m) => (
          <div key={m.id} className="lib-item">
            <button className="lib-cover" style={{ background: m.board }} onClick={() => go(`edit/${m.id}`)}>
              {covers[m.id] && <img src={covers[m.id]} alt="" />}
            </button>
            <div className="lib-meta">
              <span className="lib-title">{m.title}</span>
              <span className="muted">{new Date(m.updatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>
            </div>
            <div className="lib-actions">
              <a className="link" href={`#/read/${m.id}`}>Read</a>
              <ConfirmButton className="link" label="Delete" confirmLabel="Click to delete" onConfirm={() => remove(m)} />
            </div>
          </div>
        ))}
      </main>
    </div>
  );
}
