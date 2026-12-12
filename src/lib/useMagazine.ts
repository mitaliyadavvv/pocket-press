import { useCallback, useEffect, useRef, useState } from "react";
import { Magazine } from "./model";
import { assetUrl, loadMag, saveMag } from "./store";

// Load a magazine plus object URLs for its photos; save edits automatically.
export function useMagazine(id: string) {
  const [mag, setMagState] = useState<Magazine | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [missing, setMissing] = useState(false);
  const [saved, setSaved] = useState(true);
  const timer = useRef<number>(0);
  const latest = useRef<Magazine | null>(null);
  const dirty = useRef(false);

  useEffect(() => {
    let alive = true;
    loadMag(id).then(async (m) => {
      if (!alive) return;
      if (!m) { setMissing(true); return; }
      latest.current = m;
      setMagState(m);
      const u: Record<string, string> = {};
      for (const a of Object.keys(m.assets)) { const url = await assetUrl(a); if (url) u[a] = url; }
      if (alive) setUrls(u);
    });
    return () => { alive = false; };
  }, [id]);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (latest.current && dirty.current) { dirty.current = false; await saveMag(latest.current); }
    setSaved(true);
  }, []);

  const setMag = useCallback((fn: (m: Magazine) => Magazine) => {
    setMagState((cur) => {
      if (!cur) return cur;
      const next = fn(cur);
      latest.current = next;
      dirty.current = true;
      setSaved(false);
      clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, 500);
      return next;
    });
  }, [flush]);

  // save before leaving the page
  useEffect(() => {
    const on = () => { if (latest.current && dirty.current) { dirty.current = false; saveMag(latest.current); } };
    addEventListener("beforeunload", on);
    return () => { removeEventListener("beforeunload", on); on(); };
  }, []);

  const addUrl = useCallback((assetId: string, url: string) => setUrls((u) => ({ ...u, [assetId]: url })), []);

  return { mag, setMag, urls, addUrl, missing, saved, flush };
}
