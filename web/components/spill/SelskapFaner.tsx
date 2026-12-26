"use client";
import { useEffect, useState } from "react";

/** Faner der alt innhold ligger på siden, så søk i nettleseren og utskrift virker. */
export default function SelskapFaner({ faner }: { faner: { id: string; navn: string; innhold: React.ReactNode }[] }) {
  const [a, setA] = useState(faner[0].id);
  useEffect(() => { const f = () => { const h = window.location.hash.slice(1); if (faner.some((x) => x.id === h)) setA(h); }; f(); window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f); }, [faner]);
  const flytt = (e: React.KeyboardEvent) => { const i = faner.findIndex((x) => x.id === a), n = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : -1; if (n >= 0 && n < faner.length) { setA(faner[n].id); document.getElementById(`f-${faner[n].id}`)?.focus(); } };
  return (
    <>
      <div className="g-faner" role="tablist" onKeyDown={flytt}>{faner.map((f) => <button key={f.id} id={`f-${f.id}`} type="button" role="tab" aria-selected={a === f.id} aria-controls={`p-${f.id}`} tabIndex={a === f.id ? 0 : -1} onClick={() => { setA(f.id); history.replaceState(null, "", `#${f.id}`); }}>{f.navn}</button>)}</div>
      {faner.map((f) => <div key={f.id} id={`p-${f.id}`} role="tabpanel" aria-labelledby={`f-${f.id}`} hidden={a !== f.id}>{f.innhold}</div>)}
    </>
  );
}
