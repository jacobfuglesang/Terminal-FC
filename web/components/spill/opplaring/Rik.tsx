"use client";
import { Fragment, useEffect, useId, useRef, useState } from "react";
import { ORD } from "@/lib/spill/opplaring/ord";
import type { Tabell as T } from "@/lib/spill/opplaring/typer";

/** Et ord med prikket strek under. Trykk på det for å få en kort forklaring der du er. */
export function Ord({ id, tekst }: { id: string; tekst?: string }) {
  const o = ORD[id], [apen, setApen] = useState(false), ref = useRef<HTMLSpanElement>(null), uid = useId();
  useEffect(() => {
    if (!apen) return;
    const ut = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setApen(false); };
    document.addEventListener("pointerdown", ut); document.addEventListener("keydown", ut);
    return () => { document.removeEventListener("pointerdown", ut); document.removeEventListener("keydown", ut); };
  }, [apen]);
  // Boksen skal aldri stikke utenfor skjermen
  useEffect(() => { const b = apen ? document.getElementById(uid) : null; if (!b) return; b.style.translate = "0"; const r = b.getBoundingClientRect(), over = r.right - (document.documentElement.clientWidth - 12); if (over > 0) b.style.translate = `${-over}px`; }, [apen, uid]);
  if (!o) return <>{tekst ?? id}</>;
  return <span ref={ref} className="g-ord"><button type="button" aria-expanded={apen} aria-controls={uid} onClick={(e) => { e.preventDefault(); setApen(!apen); }}>{tekst ?? o.navn}</button>
    {apen && <span id={uid} role="note" className="g-ordboks"><b>{o.navn}</b>{o.kort}{o.eks && <i>{o.eks}</i>}{o.kap && <a href={`/kurs/${o.kap}?fra=spill`} target="_blank" rel="noopener">Les mer i kapittel {o.kap.toUpperCase()}</a>}</span>}</span>;
}

/** Hardt mellomrom i «10 %», «150 kr» og «1 200», så tallet ikke havner på en annen linje enn enheten. */
export const fast = (s: string) => s.replace(/(\d) (?=%|kr\b|mill\b|\d{3}(?!\d))/g, "$1\u00a0");
/** Enkel tekst med **fet skrift** og [[ordlistelenker]]. */
export function Rik({ t }: { t: string }) {
  return <>{t.split(/(\*\*.+?\*\*|\[\[.+?\]\])/g).map((x, i) => {
    if (x.startsWith("**")) return <b key={i}><Rik t={x.slice(2, -2)} /></b>;
    if (x.startsWith("[[")) { const [id, tekst] = x.slice(2, -2).split("|"); return <Ord key={i} id={id} tekst={tekst ?? ORD[id]?.navn.toLowerCase()} />; }
    return <Fragment key={i}>{fast(x)}</Fragment>;
  })}</>;
}
export const Avsnitt = ({ t }: { t?: string[] }) => <>{t?.map((x, i) => <p key={i}><Rik t={x} /></p>)}</>;
export const Punkter = ({ t }: { t?: string[] }) => (t?.length ? <ul className="g-punkter">{t.map((x, i) => <li key={i}><Rik t={x} /></li>)}</ul> : null);

const erTall = (v: string | number) => /^[−+]?[\d\u00a0 ]+(,\d+)?(\u00a0| )?(%|kr|x)?$|^\?$|^$/.test(String(v));
export function Tabell({ t }: { t?: T }) {
  if (!t) return null;
  const tall = t.hode.map((_, i) => i > 0 && t.rader.every((r) => erTall(r[i] ?? "")));
  return <div className="g-rull"><table className="g-tab g-otab"><thead><tr>{t.hode.map((h, i) => <th key={i} className={tall[i] ? "t-h" : undefined}>{h}</th>)}</tr></thead>
    <tbody>{t.rader.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={tall[j] ? "t-h m" : undefined}>{c}</td>)}</tr>)}</tbody></table>{t.note && <p className="g-hjelp">{t.note}</p>}</div>;
}
