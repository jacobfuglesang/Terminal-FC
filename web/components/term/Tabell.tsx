"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Celle, Kol, Rad, Svar } from "@/lib/term/typer";
import { celle, hoyre } from "@/lib/term/vis";
import { useLager } from "./Lager";

export function useMobil() {
  const [m, setM] = useState(false);
  useEffect(() => { const q = window.matchMedia("(max-width: 900px)"), f = () => setM(q.matches); f(); q.addEventListener("change", f); return () => q.removeEventListener("change", f); }, []);
  return m;
}
/** Bredden i piksler, så tekst i grafene får samme størrelse uansett panel */
export function useBredde<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null), [b, setB] = useState(0);
  useEffect(() => { const e = ref.current; if (!e) return; const o = new ResizeObserver(() => setB(Math.round(e.clientWidth))); o.observe(e); setB(Math.round(e.clientWidth)); return () => o.disconnect(); }, []);
  return [ref, b];
}
export function Smaagraf({ v }: { v: number[] }) {
  if (v.length < 3) return <span>–</span>;
  const lo = Math.min(...v), hi = Math.max(...v), r = hi - lo || 1, d = v.map((y, i) => `${i ? "L" : "M"}${((i / (v.length - 1)) * 68 + 1).toFixed(1)} ${(19 - ((y - lo) / r) * 18).toFixed(1)}`).join("");
  return <svg width="70" height="20" viewBox="0 0 70 20" aria-hidden="true"><path d={d} fill="none" stroke="#a7aeb6" strokeWidth="1.4" /></svg>;
}

const verdi = (r: Rad, k: string): Celle => (r[k] as Celle | undefined) ?? null;

export default function Tabell({ svar, full, tips, slett }: { svar: Svar; full?: boolean; tips?: Record<string, { formel: string; les: string }>; slett?: (id: number) => void }) {
  const l = useLager(), router = useRouter(), mobil = useMobil();
  const [sort, setSort] = useState<{ k: string; ned: boolean } | null>(null), [alle, setAlle] = useState(false), [apen, setApen] = useState<string | null>(null);
  const rader = useMemo(() => {
    if (!sort) return svar.rader;
    const t = (r: Rad) => verdi(r, sort.k);
    return [...svar.rader].sort((a, b) => {
      const x = t(a), y = t(b);
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1; // tomme felt ligger alltid sist
      const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "nb", { numeric: true });
      return sort.ned ? -c : c;
    });
  }, [svar, sort]);
  if (!svar.kol.length) return null;
  const grense = mobil && !full && !alle ? 8 : Infinity, vist = rader.slice(0, grense);
  const trykk = (r: Rad) => {
    if (tips && typeof r.navn === "string" && tips[r.navn]) { setApen((x) => (x === r.navn ? null : (r.navn as string))); return; }
    if (r._k) l.kjor(r._k); else if (r._h) { if (r._h.startsWith("/")) router.push(r._h); else window.open(r._h, "_blank", "noopener,noreferrer"); }
  };
  return (
    <>
      <div className="tz-tabellrull">
        <table className="tz-t">
          <thead><tr>{svar.kol.map((k) => (
            <th key={k.k} scope="col" className={`${hoyre(k) ? "r" : ""}${k.bred ? " bred" : ""}`} aria-sort={sort?.k === k.k ? (sort.ned ? "descending" : "ascending") : undefined}>
              {k.f === "graf" ? k.navn : <button type="button" onClick={() => setSort((s) => (s?.k !== k.k ? { k: k.k, ned: hoyre(k) } : s.ned === hoyre(k) ? { k: k.k, ned: !s.ned } : null))}>{k.navn}{sort?.k === k.k && <i aria-hidden="true">{sort.ned ? " ↓" : " ↑"}</i>}</button>}
            </th>))}{slett && <th><span className="sr">Slett</span></th>}</tr></thead>
          <tbody>{vist.map((r, i) => {
            const kan = !!(r._k || r._h || (tips && typeof r.navn === "string" && tips[r.navn])), t = tips && apen !== null && r.navn === apen ? tips[apen] : null;
            return [
              <tr key={`${i}-${String(verdi(r, svar.kol[0].k))}`} className={kan ? "kan" : undefined} onClick={(e) => { if (kan && !(e.target as HTMLElement).closest("button, a")) trykk(r); }}>
                {svar.kol.map((k, j) => {
                  const v = verdi(r, k.k), kl = [hoyre(k) ? "r" : "", k.lang ? "s" : "", k.bred ? "bred" : "", k.farge && typeof v === "number" && Math.abs(v) >= 0.005 ? (v > 0 ? "opp" : "ned") : ""].filter(Boolean).join(" ");
                  const inn = k.f === "graf" ? <Smaagraf v={(v as number[] | null) ?? []} /> : celle(r, k);
                  // Kommandoen ligger på en ekte knapp, så raden også kan brukes med tastatur og skjermleser
                  return <td key={k.k} className={kl}>{j === 0 && kan ? <button type="button" className={`tz-rad${r._v ? " mer" : ""}`} onClick={() => trykk(r)} aria-expanded={tips ? t !== null : undefined}>{inn}</button> : r._v && j === 0 ? <b>{inn}</b> : k.k === "u" ? inn : inn}</td>;
                })}
                {slett && <td className="r"><button type="button" className="tz-ik" aria-label={`Slett varselet for ${String(r.kode)}`} title="Slett" onClick={() => slett(Number(r._id))}>×</button></td>}
              </tr>,
              t && <tr key={`${i}-tips`} className="tips"><td colSpan={svar.kol.length}><b>Slik regnes det:</b> {t.formel}. {t.les}</td></tr>,
            ];
          })}</tbody>
        </table>
      </div>
      {rader.length > grense && <button type="button" className="tz-alle" onClick={() => setAlle(true)}>Vis alle {rader.length}</button>}
    </>
  );
}
export type { Kol };
