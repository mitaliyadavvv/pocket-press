import { useState } from "react";
import { SizePicker } from "../components/SizePicker";

export function Landing() {
  const [picking, setPicking] = useState(false);
  return (
    <div className="landing">
      <header className="top">
        <span className="mark">pocket press</span>
        <nav className="top-right">
          <a className="link" href="#/library">Your magazines</a>
        </nav>
      </header>

      <main className="hero">
        <div className="hero-copy">
          <h1>Make a magazine<br />of your trip.</h1>
          <p>
            Pick layouts taken from real travel books, drop in your photos and words,
            flip through it like a hardcover, then download a print-ready PDF.
          </p>
          <div className="hero-actions">
            <button className="btn" onClick={() => setPicking(true)}>Start a magazine</button>
            <a className="link" href="https://whereismitali.vercel.app" target="_blank" rel="noreferrer">See an example ↗</a>
          </div>
        </div>

        <div className="hero-books" aria-hidden="true">
          <div className="hero-book back"><img src="/examples/uttarakhand.webp" alt="" /></div>
          <div className="hero-book front"><img src="/examples/rajasthan.webp" alt="" /></div>
        </div>
      </main>

      <section className="steps">
        <div><span>01</span>Pick a layout for every page, from full-bleed photos to grids and notes.</div>
        <div><span>02</span>Add photos and words. Drag a photo to choose its crop.</div>
        <div><span>03</span>Read it as a 3D book, or download a PDF to print, from A3 down to pocket-sized A6.</div>
      </section>
      {picking && <SizePicker onClose={() => setPicking(false)} />}
    </div>
  );
}
