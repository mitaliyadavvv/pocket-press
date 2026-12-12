// Sharing a magazine as a link. This file is only loaded when someone shares or opens a
// shared link, so the rest of the app stays light and works fully offline.
//
//   Firestore  shared/{shareId}                 the pages + photo URLs (public to read)
//   Storage    shared/{uid}/{shareId}/{asset}   screen-size photos (public to read)
//
// People never sign in: the browser gets an anonymous Firebase ID, and only that ID can
// update or remove what it published (see firestore.rules / storage.rules).
import { initializeApp } from "firebase/app";
import { getAuth, signInAnonymously, onAuthStateChanged, User } from "firebase/auth";
import { getFirestore, doc, getDoc, setDoc, deleteDoc, serverTimestamp } from "firebase/firestore";
import { getStorage, ref, uploadBytes, getDownloadURL, deleteObject, listAll } from "firebase/storage";
import { Magazine, Page, ShareInfo } from "./model";
import { assetBlob } from "./store";

// Public web config — it identifies the project; the security rules protect the data.
const app = initializeApp({
  apiKey: "AIzaSyC9YovunZF3--T8JaTWzGbyw6COVq20lCE",
  authDomain: "pocket-press.firebaseapp.com",
  projectId: "pocket-press",
  storageBucket: "pocket-press.firebasestorage.app",
  messagingSenderId: "239737485698",
  appId: "1:239737485698:web:6b7193e2f0a77324ffb79b",
  measurementId: "G-11EG236P4R",
});
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

export type SharedMagazine = { mag: Magazine; photos: Record<string, string> };

export const shareUrl = (id: string) => `${location.origin}${location.pathname}#/m/${id}`;

// an anonymous identity for this browser (kept across visits)
function me(): Promise<User> {
  return new Promise((resolve, reject) => {
    const stop = onAuthStateChanged(auth, async (u) => {
      stop();
      try { resolve(u ?? (await signInAnonymously(auth)).user); } catch (e) { reject(e); }
    });
  });
}

// photos referenced anywhere in the magazine
function usedAssets(m: Magazine): string[] {
  const ids = new Set<string>();
  const scan = (p: Page) => p.els.forEach((e) => { if (e.kind === "image" && e.asset) ids.add(e.asset); });
  [m.cover, ...m.pages, m.back].forEach(scan);
  return [...ids].filter((id) => m.assets[id]);
}

// screen-size copy of a photo for the shared link (2000px long edge is plenty for a flipbook)
async function screenSize(blob: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return new Promise((r) => c.toBlob((b) => r(b!), "image/jpeg", 0.85));
}

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");

// Publish (or update) the shared copy. Photos already uploaded for this link are reused.
export async function publish(m: Magazine, prev: ShareInfo | undefined, onProgress?: (done: number, total: number) => void): Promise<ShareInfo> {
  const user = await me();
  const id = prev?.id ?? newId();
  const photos: Record<string, string> = {};
  const need = usedAssets(m);
  let done = 0;
  for (const assetId of need) {
    if (prev?.photos[assetId]) photos[assetId] = prev.photos[assetId];
    else {
      const blob = await assetBlob(assetId);
      if (blob) {
        const r = ref(storage, `shared/${user.uid}/${id}/${assetId}.jpg`);
        await uploadBytes(r, await screenSize(blob), { contentType: "image/jpeg", cacheControl: "public, max-age=31536000" });
        photos[assetId] = await getDownloadURL(r);
      }
    }
    onProgress?.(++done, need.length);
  }
  // Firestore rejects undefined values, so store a clean copy
  const pages = JSON.parse(JSON.stringify({ title: m.title, board: m.board, cover: m.cover, pages: m.pages, back: m.back, assets: m.assets }));
  await setDoc(doc(db, "shared", id), { owner: user.uid, ...pages, photos, updatedAt: serverTimestamp() });
  return { id, photos, publishedAt: Date.now() };
}

// Remove the shared copy and its photos.
export async function unpublish(info: ShareInfo) {
  const user = await me();
  await deleteDoc(doc(db, "shared", info.id));
  try {
    const all = await listAll(ref(storage, `shared/${user.uid}/${info.id}`));
    await Promise.all(all.items.map((i) => deleteObject(i)));
  } catch { /* photos may already be gone */ }
}

// Open a shared link (no sign-in needed).
export async function loadShared(id: string): Promise<SharedMagazine | null> {
  const snap = await getDoc(doc(db, "shared", id));
  if (!snap.exists()) return null;
  const d = snap.data();
  const mag: Magazine = {
    id, title: d.title, board: d.board, cover: d.cover, pages: d.pages, back: d.back,
    assets: d.assets ?? {}, createdAt: 0, updatedAt: 0,
  };
  return { mag, photos: d.photos ?? {} };
}
