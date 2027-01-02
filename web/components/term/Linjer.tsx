"use client";

// Linjegraf for rentekurver, sammenligning og short. x er enten datoer eller faste steg.
import { useMemo, useRef, useState } from "react";
import { tall } from "@/lib/term/vis";
import { useBredde } from "./Tabell";

// Seks farger som også kan skilles av fargeblinde på mørk bunn. Rekkefølgen er fast.
export const FARGER = ["#d98a0b", "#3987e5", "#00a888", "#9085e9", "#d55181", "#5f9e1f"];
export type Serie = { navn: string; v: (number | null)[] };
const trinn = (lo: number, hi: number, n: number) => { const r = (hi - lo) / n || 1, p = 10 ** Math.floor(Math.log10(r)), m = r / p; return (m > 5 ? 10 : m > 2 ? 5 : m > 1 ? 2 : 1) * p; };
export function akse(lo: number, hi: number, n = 4): { lo: number; hi: number; t: number[]; d: number } {
  if (lo === hi) { lo -= 1; hi += 1; }
  const s = trinn(lo, hi, n), a = Math.floor(lo / s) * s, b = Math.ceil(hi / s) * s, t: number[] = [];
  for (let x = a; x <= b + s / 1e6; x += s) t.push(Number(x.toPrecision(12)));
  return { lo: a, hi: b, t, d: s >= 1 ? 0 : Math.min(4, Math.ceil(-Math.log10(s) - 1e-9)) };
}

export default function Linjer({ x, serier, hoyde = 240, enhet = "", d = 2, punkter, merker, navn, null0 }: { x: string[]; serier: Serie[]; hoyde?: number; enhet?: string; d?: number; punkter?: boolean; merker?: (i: number) => string; navn: string; null0?: number }) {
  const [ref, B] = useBredde<HTMLDivElement>(), [i, setI] = useState<number | null>(null), svg = useRef<SVGSVGElement>(null);
  const V = 8, H = 46, T = 10, N = 24, w = Math.max(60, B - V - H), h = hoyde - T - N;
  const ak = useMemo(() => { const a = serier.flatMap((s) => s.v).filter((v): v is number => v !== null); if (null0 !== undefined) a.push(null0); return akse(Math.min(...a), Math.max(...a)); }, [serier, null0]);
  const X = (j: number) => V + (x.length < 2 ? w / 2 : (j / (x.length - 1)) * w), Y = (v: number) => T + (1 - (v - ak.lo) / (ak.hi - ak.lo)) * h;
  const nx = Math.max(2, Math.min(x.length, Math.floor(w / (merker ? 74 : 41)))), xm0 = [...new Set(Array.from({ length: nx }, (_, j) => Math.round((j / (nx - 1)) * (x.length - 1))))];
  // To merker med samme tekst sier ikke noe nytt
  const xm = merker ? xm0.filter((j, n) => n === 0 || merker(j) !== merker(xm0[n - 1])) : xm0;
  const sti = (s: Serie) => { let p = "", ny = true; s.v.forEach((v, j) => { if (v === null) return; p += `${ny ? "M" : "L"}${X(j).toFixed(1)} ${Y(v).toFixed(1)}`; ny = false; }); return p; };
  const finn = (e: React.PointerEvent) => { const r = svg.current!.getBoundingClientRect(); setI(Math.max(0, Math.min(x.length - 1, Math.round(((e.clientX - r.left - V) / w) * (x.length - 1))))); };
  return (
    <div className="tz-graf" ref={ref}>
      {serier.length > 1 && <ul className="tz-tegn">{serier.map((s, j) => <li key={s.navn}><i style={{ background: FARGER[j] }} aria-hidden="true" />{s.navn}{i !== null && <b>{s.v[i] === null ? "–" : `${tall(s.v[i]!, d)}${enhet}`}</b>}</li>)}</ul>}
      <div className="tz-les" aria-hidden="true">{i !== null ? `${x[i]}${serier.length === 1 && serier[0].v[i] !== null ? `: ${tall(serier[0].v[i]!, d)}${enhet}` : ""}` : "\u00a0"}</div>
      {B > 0 && (
        <svg ref={svg} width={B} height={hoyde} role="img" aria-label={`${navn}. Tallene står i tabellen under.`} onPointerMove={finn} onPointerDown={finn} onPointerLeave={() => setI(null)} style={{ touchAction: "pan-y", display: "block" }}>
          {ak.t.map((t) => <g key={t}><path d={`M${V} ${Y(t)}H${V + w}`} stroke={t === null0 ? "#4a525c" : "#1c2127"} /><text x={V + w + 6} y={Y(t) + 4} className="tz-akse">{tall(t, ak.d)}</text></g>)}
          {xm.map((j, n) => <text key={j} x={X(j)} y={hoyde - 7} className="tz-akse" textAnchor={n === 0 ? "start" : j === x.length - 1 ? "end" : "middle"}>{merker ? merker(j) : x[j]}</text>)}
          {serier.map((s, j) => <path key={s.navn} d={sti(s)} fill="none" stroke={FARGER[j]} strokeWidth="2" strokeLinejoin="round" />)}
          {punkter && serier.map((s, j) => s.v.map((v, n) => v !== null && <circle key={`${j}-${n}`} cx={X(n)} cy={Y(v)} r="3.5" fill={FARGER[j]} stroke="#0d0f12" strokeWidth="1.5" />))}
          {i !== null && <><path d={`M${X(i)} ${T}V${T + h}`} stroke="#6b747e" strokeDasharray="3 3" />{serier.map((s, j) => s.v[i] !== null && <circle key={s.navn} cx={X(i)} cy={Y(s.v[i]!)} r="4.5" fill={FARGER[j]} stroke="#0d0f12" strokeWidth="2" />)}</>}
        </svg>
      )}
    </div>
  );
}
