import { useEffect, useRef, useState } from "react";

// Two-step button: the first click asks, the second does it. Avoids the browser's
// confirm() popup, which some embedded browsers block silently.
export function ConfirmButton({ label, confirmLabel, onConfirm, className = "", title }: {
  label: React.ReactNode;
  confirmLabel: React.ReactNode;
  onConfirm: () => void;
  className?: string;
  title?: string;
}) {
  const [armed, setArmed] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button
      className={`${className} ${armed ? "armed" : ""}`}
      title={title}
      onClick={() => {
        if (armed) { clearTimeout(timer.current); setArmed(false); onConfirm(); return; }
        setArmed(true);
        timer.current = window.setTimeout(() => setArmed(false), 3500);
      }}
    >
      {armed ? confirmLabel : label}
    </button>
  );
}
